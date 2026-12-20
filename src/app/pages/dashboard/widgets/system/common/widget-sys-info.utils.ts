// AI-NOTICE:Schema-Version=0.1
// AI-NOTICE:Copyright-Holder=Transcend Spectrum Inc.
// AI-NOTICE:License=GPL-3.0-only
// AI-NOTICE:Project=genasis
// AI-NOTICE:Repository=https://github.com/pi0n00r/truenas-webui
import { miniSeries, serverSeries } from 'app/constants/server-series.constant';
import { Codename } from 'app/enums/codename.enum';
import { ProductEnclosure } from 'app/enums/product-enclosure.enum';

export function getServerProduct(systemProduct: string): string | undefined {
  return serverSeries.find((series) => systemProduct?.includes(series));
}

export function getProductImageSrc(systemProduct: string): string | null {
  const isKnownMini = Object.values(miniSeries).some(
    (series) => series.images.includes(systemProduct),
  );
  const isKnownServer = serverSeries.some((series) => systemProduct?.includes(series));
  return isKnownMini || isKnownServer ? 'assets/images/genasis-planet-genesis.png' : null;
}

export function getProductEnclosure(systemProduct: string): ProductEnclosure | null {
  if (!systemProduct) {
    return null;
  }
  if (systemProduct.includes('MINI-R')) {
    return ProductEnclosure.Rackmount;
  }
  if (systemProduct.includes('MINI')) {
    return ProductEnclosure.Tower;
  }
  return ProductEnclosure.Rackmount;
}

export function getSystemVersion(version: string, codename?: Codename): string {
  const goldenGate = /^26\.(1|2)\.(\d+)(?:-|$)/.exec(version);
  if (goldenGate) {
    return `Golden Gate 26.${goldenGate[1]}.${goldenGate[2]}`;
  }

  if (codename) {
    return version.replace('TrueNAS-COMMUNITY_EDITION', codename);
  }
  return version;
}
