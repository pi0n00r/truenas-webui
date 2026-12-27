import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  FormGroup, FormControl, ReactiveFormsModule,
} from '@angular/forms';
import { SpectatorHost } from '@ngneat/spectator';
import { createHostFactory, mockProvider } from '@ngneat/spectator/jest';
import { of } from 'rxjs';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudCredentialsSelectComponent } from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { IxSelectHarness } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.harness';
import { CloudCredentialService } from 'app/services/cloud-credential.service';

describe('CloudCredentialsSelectComponent', () => {
  let spectator: SpectatorHost<CloudCredentialsSelectComponent>;
  let loader: HarnessLoader;

  const host = `
    <form [formGroup]="form">
      <ix-cloud-credentials-select
        formControlName="credentials"
        [label]="label"
        [tooltip]="tooltip"
        [filterByProviders]="filterByProviders"
        [required]="required"
      ></ix-cloud-credentials-select>
    </form>
  `;

  const defaultHostProps = {
    form: new FormGroup({
      credentials: new FormControl(),
    }),
    label: '',
    required: false,
    tooltip: '',
  };

  const mockCloudCredentialService = {
    getCloudSyncCredentials: jest.fn(() => of([
      { id: '1', name: 'AWS S3', provider: { type: CloudSyncProviderName.AmazonS3 } },
      { id: '2', name: 'Dropbox', provider: { type: CloudSyncProviderName.Dropbox } },
      { id: '2', name: 'Drive', provider: { type: CloudSyncProviderName.GoogleDrive } },
      { id: '3', name: 'Storj', provider: { type: CloudSyncProviderName.Storj } },
      { id: '4', name: 'B2', provider: { type: CloudSyncProviderName.BackblazeB2 } },
    ])),
  };

  const createHost = createHostFactory({
    component: CloudCredentialsSelectComponent,
    imports: [
      ReactiveFormsModule,
    ],
    providers: [
      mockProvider(CloudCredentialService, mockCloudCredentialService),
    ],
  });

  describe('no filter by providers set', () => {
    beforeEach(() => {
      spectator = createHost(host, {
        hostProps: defaultHostProps,
      });

      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('should populate ix-select with credentials when providers are set', async () => {
      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      const optionLabels = await parallel(() => options.map((option) => option.getText()));
      expect(optionLabels).toEqual([
        '--',
        'Add New',
        'AWS S3 (Amazon S3)',
        'Dropbox (Dropbox)',
        'Drive (Google Drive)',
        'Storj (Storj)',
        'B2 (Backblaze B2)',
      ]);
    });
  });

  describe('filter by providers is ordered', () => {
    it('puts Backblaze B2 before Storj', async () => {
      spectator = createHost(host, {
        hostProps: {
          ...defaultHostProps,
          filterByProviders: [CloudSyncProviderName.BackblazeB2, CloudSyncProviderName.Storj],
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      const labels = await parallel(() => options.map((option) => option.getText()));
      expect(labels).toEqual(['--', 'Add New', 'B2 (Backblaze B2)', 'Storj (Storj)']);
    });
  });

  describe('filter by providers is set', () => {
    beforeEach(() => {
      spectator = createHost(host, {
        hostProps: {
          ...defaultHostProps,
          filterByProviders: [CloudSyncProviderName.AmazonS3],
        },
      });

      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('should populate ix-select with credentials when providers are set', async () => {
      const select = await (await loader.getHarness(IxSelectHarness)).getSelectHarness();
      await select.open();
      const options = await select.getOptions();
      const optionLabels = await parallel(() => options.map((option) => option.getText()));
      expect(optionLabels).toEqual([
        '--',
        'Add New',
        'AWS S3 (Amazon S3)',
      ]);
    });
  });
});
