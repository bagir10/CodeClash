export const EDUCATION_OFFICES = [
  'Bakı Şəhəri üzrə Təhsil İdarəsi (BŞTİ)',
  'Abşeron-Xızı Regional Təhsil İdarəsi',
  'Dağlıq Şirvan Regional Təhsil İdarəsi',
  'Gəncə-Daşkəsən Regional Təhsil İdarəsi',
  'Qarabağ Regional Təhsil İdarəsi',
  'Qazax-Tovuz Regional Təhsil İdarəsi',
  'Quba-Xaçmaz Regional Təhsil İdarəsi',
  'Lənkəran-Astara Regional Təhsil İdarəsi',
  'Mərkəzi Aran Regional Təhsil İdarəsi',
  'Mil-Muğan Regional Təhsil İdarəsi',
  'Şəki-Zaqatala Regional Təhsil İdarəsi',
  'Şərqi Zəngəzur Regional Təhsil İdarəsi',
  'Şirvan-Salyan Regional Təhsil İdarəsi',
  'Naxçıvan MR Təhsil Nazirliyi',
  'Birbaşa tabe lisey və gimnaziyalar (MÜTDA / ETN)',
  'Özəl ümumtəhsil məktəbi',
];

export const MANUAL_OVERRIDE_OFFICES = new Set([
  'Birbaşa tabe lisey və gimnaziyalar (MÜTDA / ETN)',
  'Özəl ümumtəhsil məktəbi',
]);

const REGION_TO_OFFICE_GROUPS = [
  {
    office: 'Bakı Şəhəri üzrə Təhsil İdarəsi (BŞTİ)',
    regions: ['Bakı'],
  },
  {
    office: 'Abşeron-Xızı Regional Təhsil İdarəsi',
    regions: ['Sumqayıt', 'Abşeron', 'Xızı'],
  },
  {
    office: 'Dağlıq Şirvan Regional Təhsil İdarəsi',
    regions: ['Ağsu', 'İsmayıllı', 'Qobustan', 'Şamaxı'],
  },
  {
    office: 'Gəncə-Daşkəsən Regional Təhsil İdarəsi',
    regions: ['Gəncə', 'Naftalan', 'Daşkəsən', 'Goranboy', 'Göygöl', 'Samux'],
  },
  {
    office: 'Qarabağ Regional Təhsil İdarəsi',
    regions: ['Xankəndi', 'Ağcabədi', 'Ağdam', 'Bərdə', 'Füzuli', 'Xocalı', 'Xocavənd', 'Şuşa', 'Tərtər'],
  },
  {
    office: 'Qazax-Tovuz Regional Təhsil İdarəsi',
    regions: ['Ağstafa', 'Gədəbəy', 'Qazax', 'Şəmkir', 'Tovuz'],
  },
  {
    office: 'Quba-Xaçmaz Regional Təhsil İdarəsi',
    regions: ['Xaçmaz', 'Quba', 'Qusar', 'Siyəzən', 'Şabran'],
  },
  {
    office: 'Lənkəran-Astara Regional Təhsil İdarəsi',
    regions: ['Astara', 'Cəlilabad', 'Lerik', 'Lənkəran', 'Masallı', 'Yardımlı'],
  },
  {
    office: 'Mərkəzi Aran Regional Təhsil İdarəsi',
    regions: ['Mingəçevir', 'Yevlax', 'Ağdaş', 'Göyçay', 'Kürdəmir', 'Ucar', 'Zərdab'],
  },
  {
    office: 'Mil-Muğan Regional Təhsil İdarəsi',
    regions: ['Beyləqan', 'İmişli', 'Saatlı', 'Sabirabad'],
  },
  {
    office: 'Şəki-Zaqatala Regional Təhsil İdarəsi',
    regions: ['Balakən', 'Qax', 'Qəbələ', 'Oğuz', 'Şəki', 'Zaqatala'],
  },
  {
    office: 'Şərqi Zəngəzur Regional Təhsil İdarəsi',
    regions: ['Cəbrayıl', 'Kəlbəcər', 'Qubadlı', 'Laçın', 'Zəngilan'],
  },
  {
    office: 'Şirvan-Salyan Regional Təhsil İdarəsi',
    regions: ['Şirvan', 'Biləsuvar', 'Hacıqabul', 'Neftçala', 'Salyan'],
  },
  {
    office: 'Naxçıvan MR Təhsil Nazirliyi',
    regions: ['Naxçıvan', 'Babək', 'Culfa', 'Kəngərli', 'Ordubad', 'Sədərək', 'Şahbuz', 'Şərur'],
  },
];

const REGION_TO_OFFICE_MAP = new Map();
for (const group of REGION_TO_OFFICE_GROUPS) {
  for (const r of group.regions) {
    REGION_TO_OFFICE_MAP.set(r.toLocaleLowerCase('az'), group.office);
  }
}

/**
 * Returns the matching Regional Education Directorate for a given Azerbaijani city/district name.
 */
export function getEducationOfficeByRegion(cityName) {
  const key = String(cityName || '').trim().toLocaleLowerCase('az');
  if (!key) return '';
  return REGION_TO_OFFICE_MAP.get(key) || '';
}

export const AZERBAIJAN_REGIONS = [
  'Bakı',
  'Sumqayıt',
  'Gəncə',
  'Mingəçevir',
  'Şirvan',
  'Naxçıvan',
  'Lənkəran',
  'Şəki',
  'Yevlax',
  'Xankəndi',
  'Naftalan',
  'Abşeron',
  'Ağcabədi',
  'Ağdam',
  'Ağdaş',
  'Ağstafa',
  'Ağsu',
  'Astara',
  'Babək',
  'Balakən',
  'Beyləqan',
  'Bərdə',
  'Biləsuvar',
  'Cəbrayıl',
  'Cəlilabad',
  'Culfa',
  'Daşkəsən',
  'Füzuli',
  'Gədəbəy',
  'Goranboy',
  'Göyçay',
  'Göygöl',
  'Hacıqabul',
  'Xaçmaz',
  'Xızı',
  'Xocalı',
  'Xocavənd',
  'İmişli',
  'İsmayıllı',
  'Kəlbəcər',
  'Kəngərli',
  'Kürdəmir',
  'Qax',
  'Qazax',
  'Qəbələ',
  'Qobustan',
  'Quba',
  'Qubadlı',
  'Qusar',
  'Laçın',
  'Lerik',
  'Masallı',
  'Neftçala',
  'Oğuz',
  'Ordubad',
  'Saatlı',
  'Sabirabad',
  'Salyan',
  'Samux',
  'Sədərək',
  'Siyəzən',
  'Şabran',
  'Şahbuz',
  'Şamaxı',
  'Şəmkir',
  'Şərur',
  'Şuşa',
  'Tərtər',
  'Tovuz',
  'Ucar',
  'Yardımlı',
  'Zaqatala',
  'Zəngilan',
  'Zərdab',
];
