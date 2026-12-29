// AI-NOTICE:Schema-Version=0.1
// AI-NOTICE:Copyright-Holder=Transcend Spectrum Inc.
// AI-NOTICE:License=GPL-3.0-only
// AI-NOTICE:Project=genasis
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit,
} from '@angular/core';
import { Validators, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { FormBuilder } from '@ngneat/reactive-forms';
import { UntilDestroy, untilDestroyed } from '@ngneat/until-destroy';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap, takeUntil, tap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudsyncTransferSetting, cloudsyncTransferSettingLabels } from 'app/enums/cloudsync-transfer-setting.enum';
import { ExplorerNodeType } from 'app/enums/explorer-type.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextCloudBackup } from 'app/helptext/data-protection/cloud-backup/cloud-backup';
import { CloudBackup, CloudBackupUpdate } from 'app/interfaces/cloud-backup.interface';
import { SelectOption, newOption } from 'app/interfaces/option.interface';
import { ExplorerNodeData, TreeNode } from 'app/interfaces/tree-node.interface';
import { CloudCredentialsSelectComponent } from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { IxCheckboxComponent } from 'app/modules/forms/ix-forms/components/ix-checkbox/ix-checkbox.component';
import { IxChipsComponent } from 'app/modules/forms/ix-forms/components/ix-chips/ix-chips.component';
import { IxExplorerComponent } from 'app/modules/forms/ix-forms/components/ix-explorer/ix-explorer.component';
import { TreeNodeProvider } from 'app/modules/forms/ix-forms/components/ix-explorer/tree-node-provider.interface';
import { IxFieldsetComponent } from 'app/modules/forms/ix-forms/components/ix-fieldset/ix-fieldset.component';
import { IxInputComponent } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.component';
import { IxSelectComponent } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.component';
import { IxTextareaComponent } from 'app/modules/forms/ix-forms/components/ix-textarea/ix-textarea.component';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { ModalHeaderComponent } from 'app/modules/slide-ins/components/modal-header/modal-header.component';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { FilesystemService } from 'app/services/filesystem.service';

type FormValue = CloudBackupFormComponent['form']['value'];

@UntilDestroy()
@Component({
  selector: 'ix-cloud-backup-form',
  templateUrl: './cloud-backup-form.component.html',
  styleUrls: ['./cloud-backup-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    ModalHeaderComponent,
    MatCard,
    MatCardContent,
    ReactiveFormsModule,
    IxFieldsetComponent,
    IxExplorerComponent,
    CloudCredentialsSelectComponent,
    IxSelectComponent,
    IxInputComponent,
    SchedulerComponent,
    IxCheckboxComponent,
    IxTextareaComponent,
    IxChipsComponent,
    FormActionsComponent,
    RequiresRolesDirective,
    MatButton,
    TestDirective,
    TranslateModule,
  ],
})
export class CloudBackupFormComponent implements OnInit {
  get isNew(): boolean {
    return !this.editingTask;
  }

  get isNewBucketOptionSelected(): boolean {
    return this.form.value.bucket === newOption;
  }

  get title(): string {
    return this.isNew
      ? this.translate.instant('Add Cloud Backup Task')
      : this.translate.instant('Edit Cloud Backup Task');
  }

  protected readonly newBucketOption = {
    label: this.translate.instant('Add new'),
    value: newOption,
    disabled: false,
  };

  protected form = this.fb.group({
    path: ['', [Validators.required]],
    credentials: [null as number, [Validators.required]],
    schedule: [CronPresetValue.Daily, [Validators.required]],
    exclude: [[] as string[]],
    pre_script: [''],
    post_script: [''],
    description: ['', [Validators.required]],
    snapshot: [false],
    absolute_paths: [false],
    transfer_setting: [CloudsyncTransferSetting.Default],
    args: [''],
    enabled: [true],
    password: ['', [Validators.required]],
    keep_last: [null as number, [Validators.required]],

    folder: ['', [Validators.required]],
    bucket: ['', [Validators.required]],
    bucket_input: ['', [Validators.required]],
    s3_endpoint: [''],
  });

  isLoading = false;
  editingTask: CloudBackup | undefined;

  bucketOptions$ = of<SelectOption[]>([]);
  transferSettings$ = this.api.call('cloud_backup.transfer_setting_choices').pipe(
    map((availableSettings) => {
      const allOptions = mapToOptions(cloudsyncTransferSettingLabels, this.translate);
      return allOptions.filter((option) => availableSettings.includes(option.value as CloudsyncTransferSetting));
    }),
  );

  fileNodeProvider: TreeNodeProvider;
  bucketNodeProvider: TreeNodeProvider;

  readonly newOption = newOption;
  protected readonly requiredRoles = [Role.CloudBackupWrite];
  protected readonly CloudSyncProviderName = CloudSyncProviderName;
  protected isB2Credential = false;

  readonly helptext = helptextCloudBackup;

  constructor(
    private translate: TranslateService,
    private fb: FormBuilder,
    private api: ApiService,
    private cdr: ChangeDetectorRef,
    private errorHandler: FormErrorHandlerService,
    private snackbar: SnackbarService,
    private filesystemService: FilesystemService,
    private cloudCredentialService: CloudCredentialService,
    public slideInRef: SlideInRef<CloudBackup | undefined, CloudBackup | false>,
  ) {
    this.slideInRef.requireConfirmationWhen(() => {
      return of(this.form.dirty);
    });
    this.editingTask = slideInRef.getData();
  }

  ngOnInit(): void {
    this.setFileNodeProvider();
    this.setBucketNodeProvider();

    this.listenForCredentialsChanges();
    this.listenForBucketChanges();
    this.listenForBucketInputChanges();

    if (this.editingTask) {
      this.setTaskForEdit(this.editingTask);
      this.form.controls.absolute_paths.disable();
    } else {
      this.listenForTakeSnapshotChanges();
    }
  }

  loadBucketOptions(credentialId: number): void {
    this.isLoading = true;
    this.cloudCredentialService.getBuckets(credentialId)
      .pipe(takeUntil(this.form.controls.credentials.valueChanges), untilDestroyed(this))
      .subscribe({
        next: (buckets) => {
          const bucketOptions = buckets.map((bucket) => ({
            label: bucket.Name,
            value: bucket.Path,
            disabled: !bucket.Enabled,
          }));
          bucketOptions.unshift(this.newBucketOption);
          this.bucketOptions$ = of(bucketOptions);
          this.isLoading = false;
          this.form.controls.bucket.enable({ emitEvent: false });
          if (this.isNewBucketOptionSelected) {
            this.form.controls.bucket_input.enable({ emitEvent: false });
          } else {
            this.form.controls.bucket_input.disable({ emitEvent: false });
          }
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          console.error(error);
          this.isLoading = false;
          this.bucketOptions$ = of([this.newBucketOption]);
          this.form.controls.bucket.enable();
          this.cdr.markForCheck();
        },
      });
  }

  getBucketsNodeProvider(): TreeNodeProvider {
    return (node: TreeNode<ExplorerNodeData>) => {
      let bucket = '';
      if (this.form.controls.bucket.enabled && this.form.value.bucket !== newOption) {
        bucket = this.form.controls.bucket.value;
      } else if (this.form.controls.bucket_input.enabled) {
        bucket = this.form.controls.bucket_input.value;
      }

      const data = {
        credentials: this.form.controls.credentials.value,
        attributes: {
          bucket,
          folder: node.data.path,
        },
        args: '',
      };

      if (bucket === '') {
        delete data.attributes.bucket;
      }

      return this.api.call('cloudsync.list_directory', [data]).pipe(
        map((listing) => {
          const nodes: ExplorerNodeData[] = [];

          listing.forEach((file) => {
            if (file.IsDir) {
              nodes.push({
                path: `${data.attributes.folder}/${file.Name}`.replace(/\/+/g, '/'),
                name: file.Name,
                type: ExplorerNodeType.Directory,
                hasChildren: true,
              });
            }
          });

          return nodes;
        }),
      );
    };
  }

  setTaskForEdit(editingTask: CloudBackup): void {
    this.form.patchValue({
      ...editingTask,
      schedule: scheduleToCrontab(editingTask.schedule) as CronPresetValue,
      path: editingTask.path,
      credentials: editingTask.credentials.id,
      folder: editingTask.attributes.folder as string,
      bucket: editingTask.attributes.bucket === newOption ? '' : editingTask.attributes.bucket as string || '',
      bucket_input: editingTask.credentials.provider.type === CloudSyncProviderName.BackblazeB2
        ? editingTask.attributes.bucket as string
        : '',
      s3_endpoint: editingTask.attributes.s3_endpoint as string || '',
    });
  }

  onSubmit(): void {
    if (this.form.invalid || this.isLoading) {
      return;
    }

    const payload = this.prepareData(this.form.value);
    let request$ = this.api.call('cloud_backup.create', [payload]);

    this.isLoading = true;

    if (this.editingTask) {
      request$ = this.api.call('cloud_backup.update', [this.editingTask.id, payload]);
    }

    request$.pipe(untilDestroyed(this)).subscribe({
      next: (response: CloudBackup) => {
        if (this.isNew) {
          this.snackbar.success(this.translate.instant('Task created'));
        } else {
          this.snackbar.success(this.translate.instant('Task updated'));
        }
        this.isLoading = false;
        this.cdr.markForCheck();
        this.slideInRef.close({ response, error: null });
      },
      error: (error: unknown) => {
        this.isLoading = false;
        this.errorHandler.handleValidationErrors(error, this.form);
        this.cdr.markForCheck();
      },
    });
  }

  private listenForCredentialsChanges(): void {
    this.form.controls.credentials.valueChanges
      .pipe(
        startWith(this.form.controls.credentials.value),
        distinctUntilChanged(),
        tap((credentialId) => {
          this.isLoading = Boolean(credentialId);
          this.updateSelectedProvider(undefined);
          this.form.controls.folder.disable({ emitEvent: false });
          this.form.controls.bucket.disable({ emitEvent: false });
          this.form.controls.bucket_input.disable({ emitEvent: false });
          if (credentialId !== this.editingTask?.credentials?.id) {
            this.form.controls.bucket.patchValue('', { emitEvent: false });
            this.form.controls.bucket_input.patchValue('', { emitEvent: false });
          }
        }),
        switchMap((credentialId) => {
          if (!credentialId) {
            return of(undefined);
          }

          return this.cloudCredentialService.getCloudSyncCredentials().pipe(
            map((credentials) => credentials.find((credential) => credential.id === credentialId)),
            catchError((error: unknown) => {
              console.error(error);
              return of(undefined);
            }),
          );
        }),
        untilDestroyed(this),
      )
      .subscribe((credential) => {
        this.isLoading = false;
        const provider = credential?.provider.type;
        if (provider !== CloudSyncProviderName.BackblazeB2 && provider !== CloudSyncProviderName.Storj) {
          if (this.form.controls.credentials.value) {
            this.form.controls.credentials.setErrors({ providerUnavailable: true });
          }
          this.cdr.markForCheck();
          return;
        }

        this.updateSelectedProvider(provider);
        this.form.controls.folder.enable({ emitEvent: false });
        if (this.isB2Credential) {
          this.form.controls.bucket_input.enable({ emitEvent: false });
        } else {
          this.loadBucketOptions(credential.id);
        }
      });
  }

  private updateSelectedProvider(provider: CloudSyncProviderName | undefined): void {
    this.isB2Credential = provider === CloudSyncProviderName.BackblazeB2;
    const endpoint = this.form.controls.s3_endpoint;
    if (this.isB2Credential) {
      endpoint.setValidators([
        Validators.required,
        Validators.pattern(/^(https:\/\/)?s3\.[a-z0-9]+(?:-[a-z0-9]+)*\.backblazeb2\.com$/i),
      ]);
    } else {
      endpoint.clearValidators();
    }
    endpoint.updateValueAndValidity({ emitEvent: false });
    this.cdr.markForCheck();
  }

  private listenForBucketChanges(): void {
    this.form.controls.bucket.valueChanges
      .pipe(untilDestroyed(this))
      .subscribe((value) => {
        if (this.isB2Credential) {
          this.form.controls.bucket_input.enable({ emitEvent: false });
        } else if (this.form.controls.bucket.enabled && value === newOption) {
          this.form.controls.bucket_input.patchValue('');
          this.form.controls.bucket_input.enable();
        } else {
          this.form.controls.bucket_input.disable();
        }
        this.setBucketNodeProvider();
      });
  }

  private listenForBucketInputChanges(): void {
    this.form.controls.bucket_input.valueChanges
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        untilDestroyed(this),
      )
      .subscribe(() => {
        this.setBucketNodeProvider();
      });
  }

  private listenForTakeSnapshotChanges(): void {
    this.form.controls.snapshot.valueChanges
      .pipe(untilDestroyed(this))
      .subscribe((takeSnapshot) => {
        if (takeSnapshot) {
          this.form.controls.absolute_paths.setValue(false);
          this.form.controls.absolute_paths.disable();
        } else {
          this.form.controls.absolute_paths.enable();
        }
      });
  }

  private prepareData(formValue: FormValue): CloudBackupUpdate {
    const attributes: CloudBackupUpdate['attributes'] = {
      folder: formValue.folder,
      bucket: this.isB2Credential || (this.form.value.bucket_input && this.isNewBucketOptionSelected)
        ? formValue.bucket_input
        : formValue.bucket,
    };

    if (this.isB2Credential) {
      attributes.s3_endpoint = formValue.s3_endpoint;
    }

    const {
      // eslint-disable-next-line @typescript-eslint/naming-convention
      folder, bucket, bucket_input, s3_endpoint, ...restOfValues
    } = formValue;

    const value: CloudBackupUpdate = {
      ...restOfValues,
      attributes,
      include: [],
      schedule: crontabToSchedule(formValue.schedule),
    };

    return value;
  }

  private setFileNodeProvider(): void {
    this.fileNodeProvider = this.filesystemService.getFilesystemNodeProvider({
      datasetsAndZvols: true,
    });
  }

  private setBucketNodeProvider(): void {
    this.bucketNodeProvider = this.getBucketsNodeProvider();
  }
}
