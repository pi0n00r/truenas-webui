import {
  SpectatorService, createServiceFactory, mockProvider,
} from '@ngneat/spectator/jest';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { TestScheduler } from 'rxjs/testing';
import { getTestScheduler } from 'app/core/testing/utils/get-test-scheduler.utils';
import { AppExtraCategory } from 'app/enums/app-extra-category.enum';
import { AppsFiltersSort, AppsFiltersValues } from 'app/interfaces/apps-filters-values.interface';
import { AvailableApp } from 'app/interfaces/available-app.interface';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { AppsFilterState, AppsFilterStore, currentNextcloudOffering } from 'app/pages/apps/store/apps-filter-store.service';
import { AppsByCategory, AppsStore } from 'app/pages/apps/store/apps-store.service';

describe('AppsFilterStore', () => {
  let spectator: SpectatorService<AppsFilterStore>;
  let testScheduler: TestScheduler;

  const initialState: AppsFilterState = {
    filteredApps: [],
    isFilterApplied: false,
    filter: {
      categories: [],
      sort: null,
    },
    searchQuery: '',
    train: null,
    offer: null,
    isLoading: false,
  };
  const installedAndRecommendedApp: AvailableApp = {
    catalog: 'TRUENAS',
    installed: true,
    categories: ['storage'],
    description: 'Syncthing is a continuous file synchronization program.',
    last_update: { $date: 1683822035000 },
    name: 'syncthing',
    train: 'stable',
    recommended: true,
    title: 'Syncthing',
  } as AvailableApp;

  const plexApp: AvailableApp = {
    catalog: 'TRUENAS',
    installed: false,
    categories: ['media'],
    description: 'Plex is an app',
    home: 'plex.net',
    last_update: { $date: 1683822036000 },
    name: 'plex',
    train: 'community',
    recommended: false,
    title: 'Plex',
  } as AvailableApp;
  const availableApps: AvailableApp[] = [
    { ...plexApp },
    { ...installedAndRecommendedApp },
  ];

  const availableApps$ = new BehaviorSubject<AvailableApp[]>([...availableApps]);

  const createService = createServiceFactory({
    service: AppsFilterStore,
    providers: [
      mockProvider(AppsStore, {
        availableApps$,
        appsCategories$: of(['storage', 'media'] as string[]),
        recommendedApps$: of([{ ...installedAndRecommendedApp }]) as Observable<AvailableApp[]>,
        latestApps$: of([{ ...installedAndRecommendedApp }]) as Observable<AvailableApp[]>,
      }),
      mockProvider(ApplicationsService, {
        getAvailableApps: jest.fn(() => of(availableApps)) as () => Observable<AvailableApp[]>,
        getLatestApps: jest.fn(() => of([{ ...installedAndRecommendedApp }])) as () => Observable<AvailableApp[]>,
        convertDateToRelativeDate: jest.fn(() => '') as () => string,
      }),
    ],
  });

  beforeEach(() => {
    availableApps$.next([...availableApps]);
    spectator = createService();
    testScheduler = getTestScheduler();
  });

  it('resolves the branded offering without selecting stock Nextcloud', () => {
    const stock = {
      name: 'nextcloud', title: 'Nextcloud', train: 'stable', healthy: true, latest_version: '2.3.106',
    } as AvailableApp;
    const branded = {
      name: 'catalog-chosen-package',
      title: 'geNASis Nextcloud 34',
      train: 'stable',
      healthy: true,
      latest_version: '1.2.8',
    } as AvailableApp;
    expect(currentNextcloudOffering([stock, branded])).toBe(branded);
    expect(currentNextcloudOffering([stock])).toBeNull();
    expect(currentNextcloudOffering([branded, { ...branded, name: 'second' }])).toBeNull();
    expect(currentNextcloudOffering([{ ...branded, healthy: false }])).toBeNull();
  });

  it('ignores an older category filter when opening the current stable offer', () => {
    const stock = {
      ...plexApp, name: 'nextcloud', title: 'Nextcloud', train: 'stable', healthy: true, latest_version: '2.3.106', categories: ['storage'],
    } as AvailableApp;
    const branded = {
      ...plexApp, name: 'current-package', title: 'geNASis Nextcloud 34', train: 'stable', healthy: true, latest_version: '1.2.8', categories: ['storage'],
    } as AvailableApp;
    availableApps$.next([...availableApps, stock, branded]);
    try {
      spectator.service.setState({ ...spectator.service.state(), filteredApps: [stock], filter: { categories: ['media'], sort: null } });
      spectator.service.applyTrainFilter('stable');
      spectator.service.applyOfferFilter('nextcloud');
      let names: string[] = [];
      spectator.service.searchedApps$.subscribe((sections) => {
        names = sections.flatMap((section) => section.apps.map((app) => app.name));
      });
      expect(names).toContain('current-package');
      expect(names).not.toContain('nextcloud');
    } finally {
      availableApps$.next([...availableApps]);
    }
  });

  it('holds a selected train independently of search text', () => {
    spectator.service.applyTrainFilter('stable');
    expect(spectator.service.state().train).toBe('stable');
    spectator.service.resetFilters();
    expect(spectator.service.state().train).toBeNull();
    expect(spectator.service.state().offer).toBeNull();
  });

  it('keeps only stable apps when an alert supplies a stable train filter', () => {
    spectator.service.applySearchQuery('');
    spectator.service.applyTrainFilter('stable');
    let names: string[] = [];
    spectator.service.searchedApps$.subscribe((sections) => {
      names = sections.flatMap((section) => section.apps.map((app) => app.name));
    });
    expect(names).toContain('syncthing');
    expect(names).not.toContain('plex');
  });

  it('initializes the correct state', () => {
    testScheduler.run(({ expectObservable }) => {
      expectObservable(spectator.service.state$).toBe('b', {
        b: {
          ...initialState,
        } as AppsFilterState,
      });
    });
  });

  it('returns the correct searched apps from string', () => {
    spectator.service.applySearchQuery('plex');
    testScheduler.run(({ expectObservable }) => {
      expectObservable(spectator.service.searchedApps$).toBe('b', {
        b: [
          {
            apps: [],
            category: AppExtraCategory.NewAndUpdated,
            title: 'New & Updated Apps',
            totalApps: 0,
          },
          {
            apps: [],
            category: AppExtraCategory.Recommended,
            title: 'Recommended Apps',
            totalApps: 0,
          },
          {
            apps: [],
            category: 'storage',
            title: 'storage',
            totalApps: 0,
          },
          {
            apps: [{ ...plexApp }],
            category: 'media',
            title: 'media',
            totalApps: 1,
          },
        ],
      });
    });
  });

  it('returns the correct searched apps with the name sorting', () => {
    testScheduler.run(({ expectObservable }) => {
      expectObservable(spectator.service.isFilterApplied$).toBe('a', {
        a: false,
      });
    });
    testScheduler.run(({ expectObservable }) => {
      spectator.service.applyFilters({
        categories: ['media'],
        sort: AppsFiltersSort.Title,
      });
      expectObservable(spectator.service.searchedApps$).toBe('a', {
        a: [
          {
            title: 'P',
            category: 'P',
            totalApps: 1,
            apps: [{ ...plexApp }],
          },
          {
            title: 'S',
            category: 'S',
            totalApps: 1,
            apps: [{ ...installedAndRecommendedApp }],
          },
        ] as AppsByCategory[],
      });
      expectObservable(spectator.service.isFilterApplied$).toBe('a', {
        a: true,
      });
    });
  });

  it('returns the correct searched and filtered apps with the update sorting', () => {
    testScheduler.run(({ expectObservable }) => {
      expectObservable(spectator.service.isFilterApplied$).toBe('a', {
        a: false,
      });
    });
    testScheduler.run(({ expectObservable }) => {
      spectator.service.applyFilters({
        categories: ['media'],
        sort: AppsFiltersSort.LastUpdate,
      });
      expectObservable(spectator.service.searchedApps$).toBe('b', {
        b: [{
          category: '',
          title: '',
          totalApps: 2,
          apps: [...availableApps],
        }],
      });
      expectObservable(spectator.service.isFilterApplied$).toBe('a', {
        a: true,
      });
    });
  });

  it('emits the updated search query when search query is applied', () => {
    testScheduler.run(({ expectObservable }) => {
      spectator.service.applySearchQuery('plex');
      expectObservable(spectator.service.searchQuery$).toBe('a', {
        a: 'plex',
      });
    });
  });

  it('emits the correct filter values when they are updated', () => {
    testScheduler.run(({ expectObservable }) => {
      spectator.service.applyFilters({
        categories: ['storage'],
        sort: AppsFiltersSort.Title,
      });
      expectObservable(spectator.service.filterValues$).toBe('a', {
        a: {
          categories: ['storage'],
          sort: AppsFiltersSort.Title,
        } as AppsFiltersValues,
      });
    });
  });

  it('emits apps grouped by categories for dashboard', () => {
    testScheduler.run(({ expectObservable }) => {
      expectObservable(spectator.service.appsByCategories$).toBe('a', {
        a: [
          {
            apps: [
              { ...installedAndRecommendedApp, categories: ['storage', AppExtraCategory.NewAndUpdated] },
            ],
            category: AppExtraCategory.NewAndUpdated,
            title: 'New & Updated Apps',
            totalApps: 1,
          },
          {
            apps: [
              { ...installedAndRecommendedApp, categories: ['storage', AppExtraCategory.Recommended] },
            ],
            category: AppExtraCategory.Recommended,
            title: 'Recommended Apps',
            totalApps: 1,
          },
          {
            apps: [
              { ...installedAndRecommendedApp },
            ],
            category: 'storage',
            title: 'storage',
            totalApps: 1,
          },
          {
            apps: [
              { ...plexApp },
            ],
            category: 'media',
            title: 'media',
            totalApps: 1,
          },
        ],
      });
    });
  });
});
