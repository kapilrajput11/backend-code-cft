import { Injectable } from '@nestjs/common';
import countryCallingCode from 'country-calling-code';

@Injectable()
export class RegionHelperService {
  private readonly countryContinentMap: Record<string, string> = {
    US: 'North America',
    CA: 'North America',
    BR: 'South America',
    AR: 'South America',
    GB: 'Europe',
    FR: 'Europe',
    DE: 'Europe',
    IN: 'Asia',
    CN: 'Asia',
    JP: 'Asia',
    PK: 'Asia',
    AE: 'Asia',
    SA: 'Asia',
    NG: 'Africa',
    ZA: 'Africa',
    AU: 'Oceania',
    NZ: 'Oceania',
  };

  getCountryCodeFromDialCode(dialCode: string): string | null {
    const normalizedDialCode = dialCode.replace('+', '');
    const match = countryCallingCode.find((c: any) =>
      c.countryCodes.includes(normalizedDialCode),
    );
    return match ? match.isoCode2 : null;
  }

  getRegionFromDialCode(dialCode: string): string | null {
    const countryCode = this.getCountryCodeFromDialCode(dialCode);
    if (!countryCode) return null;
    return this.countryContinentMap[countryCode.toUpperCase()] || null;
  }
}
