import { normalizeName, staticFamily } from './fontFolder'
import { googleFont } from './googleFonts'
import { FontRef } from './types'

export type SourceId = 'pretendard' | 'pretendard-jp' | 'google-fonts' | 'spoqa' | 'expo' | 'inter'

export type FontSource = {
  id: SourceId
  label: string
  upstream: string
  kind: 'first-party' | 'repackaged'
}

export const SOURCES: Record<SourceId, FontSource> = {
  pretendard: {
    id: 'pretendard',
    label: 'Pretendard',
    upstream: 'github.com/orioncactus/pretendard',
    kind: 'first-party'
  },
  'pretendard-jp': {
    id: 'pretendard-jp',
    label: 'Pretendard JP',
    upstream: 'github.com/orioncactus/pretendard',
    kind: 'first-party'
  },
  'google-fonts': {
    id: 'google-fonts',
    label: 'Google Fonts',
    upstream: 'github.com/google/fonts',
    kind: 'first-party'
  },
  spoqa: {
    id: 'spoqa',
    label: 'Spoqa',
    upstream: 'github.com/spoqa/spoqa-han-sans',
    kind: 'first-party'
  },
  expo: {
    id: 'expo',
    label: 'Expo Google Fonts',
    upstream: 'github.com/expo/google-fonts',
    kind: 'repackaged'
  },
  inter: {
    id: 'inter',
    label: 'Inter',
    upstream: 'github.com/rsms/inter',
    kind: 'first-party'
  }
}

export type CatalogEntry = FontRef & {
  weight: number
  italic: boolean
  url: string
  license: string
  source: SourceId
  hangul: boolean
  build?: string
  figmaBundled?: true
}

const OFL = 'SIL Open Font License 1.1'

const PRETENDARD_VERSION = '1.3.9'
const GOOGLE_FONTS =
  'https://cdn.jsdelivr.net/gh/google/fonts@3b1480ea4b6e15fed70a42f4cb29216476a044ed'
const SPOQA =
  'https://cdn.jsdelivr.net/gh/spoqa/spoqa-han-sans@6473330babd9f8e486114f1d9a7e7166e2028c51'

type Weighted = { style: string; weight: number }

const WEIGHTS_9: Weighted[] = [
  { style: 'Thin', weight: 100 },
  { style: 'ExtraLight', weight: 200 },
  { style: 'Light', weight: 300 },
  { style: 'Regular', weight: 400 },
  { style: 'Medium', weight: 500 },
  { style: 'SemiBold', weight: 600 },
  { style: 'Bold', weight: 700 },
  { style: 'ExtraBold', weight: 800 },
  { style: 'Black', weight: 900 }
]

const REGULAR_ONLY: Weighted[] = [{ style: 'Regular', weight: 400 }]

type FamilyGroup = {
  source: SourceId
  latinOnly?: true
  families: string[]
  styles: Weighted[]
  file: (style: string) => string
  license: string
  build?: string
  figmaBundled?: true
}

const GROUPS: FamilyGroup[] = [
  {
    source: 'pretendard',
    families: ['Pretendard', 'Pretendard Variable'],
    styles: WEIGHTS_9,
    build: PRETENDARD_VERSION,
    file: (style) =>
      `https://cdn.jsdelivr.net/npm/pretendard@${PRETENDARD_VERSION}/dist/public/static/alternative/Pretendard-${style}.ttf`,
    license: `Pretendard · ${OFL}`
  },
  {
    source: 'pretendard-jp',
    families: ['Pretendard JP', 'Pretendard JP Variable'],
    styles: WEIGHTS_9,
    build: PRETENDARD_VERSION,
    file: (style) =>
      `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v${PRETENDARD_VERSION}/packages/pretendard-jp/dist/public/static/alternative/PretendardJP-${style}.ttf`,
    license: `Pretendard JP · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Nanum Gothic', 'NanumGothic'],
    styles: [
      { style: 'Regular', weight: 400 },
      { style: 'Bold', weight: 700 },
      { style: 'ExtraBold', weight: 800 }
    ],
    file: (style) => `${GOOGLE_FONTS}/ofl/nanumgothic/NanumGothic-${style}.ttf`,
    license: `Nanum Gothic · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Nanum Myeongjo', 'NanumMyeongjo'],
    styles: [
      { style: 'Regular', weight: 400 },
      { style: 'Bold', weight: 700 },
      { style: 'ExtraBold', weight: 800 }
    ],
    file: (style) => `${GOOGLE_FONTS}/ofl/nanummyeongjo/NanumMyeongjo-${style}.ttf`,
    license: `Nanum Myeongjo · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Nanum Gothic Coding', 'NanumGothicCoding'],
    styles: [
      { style: 'Regular', weight: 400 },
      { style: 'Bold', weight: 700 }
    ],
    file: (style) => `${GOOGLE_FONTS}/ofl/nanumgothiccoding/NanumGothicCoding-${style}.ttf`,
    license: `Nanum Gothic Coding · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Nanum Pen Script', 'Nanum Pen'],
    styles: REGULAR_ONLY,
    file: () => `${GOOGLE_FONTS}/ofl/nanumpenscript/NanumPenScript-Regular.ttf`,
    license: `Nanum Pen Script · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Nanum Brush Script'],
    styles: REGULAR_ONLY,
    file: () => `${GOOGLE_FONTS}/ofl/nanumbrushscript/NanumBrushScript-Regular.ttf`,
    license: `Nanum Brush Script · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Gothic A1'],
    styles: WEIGHTS_9,
    file: (style) => `${GOOGLE_FONTS}/ofl/gothica1/GothicA1-${style}.ttf`,
    license: `Gothic A1 · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Gowun Dodum'],
    styles: REGULAR_ONLY,
    file: () => `${GOOGLE_FONTS}/ofl/gowundodum/GowunDodum-Regular.ttf`,
    license: `Gowun Dodum · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Gowun Batang'],
    styles: [
      { style: 'Regular', weight: 400 },
      { style: 'Bold', weight: 700 }
    ],
    file: (style) => `${GOOGLE_FONTS}/ofl/gowunbatang/GowunBatang-${style}.ttf`,
    license: `Gowun Batang · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['IBM Plex Sans KR'],
    styles: WEIGHTS_9.filter(({ weight }) => weight <= 700),
    file: (style) => `${GOOGLE_FONTS}/ofl/ibmplexsanskr/IBMPlexSansKR-${style}.ttf`,
    license: `IBM Plex Sans KR · ${OFL}`
  },
  {
    source: 'spoqa',
    families: ['Spoqa Han Sans Neo'],
    styles: [
      { style: 'Thin', weight: 100 },
      { style: 'Light', weight: 300 },
      { style: 'Regular', weight: 400 },
      { style: 'Medium', weight: 500 },
      { style: 'Bold', weight: 700 }
    ],
    file: (style) => `${SPOQA}/Original/SpoqaHanSansNeo/SpoqaHanSansNeo-${style}.ttf`,
    license: `Spoqa Han Sans Neo · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Do Hyeon'],
    styles: REGULAR_ONLY,
    file: () => `${GOOGLE_FONTS}/ofl/dohyeon/DoHyeon-Regular.ttf`,
    license: `Do Hyeon · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Jua'],
    styles: REGULAR_ONLY,
    file: () => `${GOOGLE_FONTS}/ofl/jua/Jua-Regular.ttf`,
    license: `Jua · ${OFL}`
  },
  {
    source: 'google-fonts',
    families: ['Black Han Sans'],
    styles: REGULAR_ONLY,
    file: () => `${GOOGLE_FONTS}/ofl/blackhansans/BlackHanSans-Regular.ttf`,
    license: `Black Han Sans · ${OFL}`
  }
]

type ExpoFamily = {
  slug: string
  family: string
  prefix: string
  version: string
  hangul?: true
  styles: string[]
}

const EXPO_FAMILIES: ExpoFamily[] = [
  {
    slug: 'roboto',
    family: 'Roboto',
    prefix: 'Roboto',
    version: '0.4.3',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'open-sans',
    family: 'Open Sans',
    prefix: 'OpenSans',
    version: '0.4.2',
    styles: [
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic'
    ]
  },
  {
    slug: 'montserrat',
    family: 'Montserrat',
    prefix: 'Montserrat',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'raleway',
    family: 'Raleway',
    prefix: 'Raleway',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'nunito',
    family: 'Nunito',
    prefix: 'Nunito',
    version: '0.4.2',
    styles: [
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'nunito-sans',
    family: 'Nunito Sans',
    prefix: 'NunitoSans',
    version: '0.4.2',
    styles: [
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'work-sans',
    family: 'Work Sans',
    prefix: 'WorkSans',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'source-sans-3',
    family: 'Source Sans 3',
    prefix: 'SourceSans3',
    version: '0.4.1',
    styles: [
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'noto-sans',
    family: 'Noto Sans',
    prefix: 'NotoSans',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'noto-serif',
    family: 'Noto Serif',
    prefix: 'NotoSerif',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'oswald',
    family: 'Oswald',
    prefix: 'Oswald',
    version: '0.4.2',
    styles: ['200ExtraLight', '300Light', '400Regular', '500Medium', '600SemiBold', '700Bold']
  },
  {
    slug: 'merriweather',
    family: 'Merriweather',
    prefix: 'Merriweather',
    version: '0.4.2',
    styles: [
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'playfair-display',
    family: 'Playfair Display',
    prefix: 'PlayfairDisplay',
    version: '0.4.2',
    styles: [
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'dm-sans',
    family: 'DM Sans',
    prefix: 'DMSans',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'manrope',
    family: 'Manrope',
    prefix: 'Manrope',
    version: '0.4.2',
    styles: [
      '200ExtraLight',
      '300Light',
      '400Regular',
      '500Medium',
      '600SemiBold',
      '700Bold',
      '800ExtraBold'
    ]
  },
  {
    slug: 'rubik',
    family: 'Rubik',
    prefix: 'Rubik',
    version: '0.4.2',
    styles: [
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'karla',
    family: 'Karla',
    prefix: 'Karla',
    version: '0.4.2',
    styles: [
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic'
    ]
  },
  {
    slug: 'space-grotesk',
    family: 'Space Grotesk',
    prefix: 'SpaceGrotesk',
    version: '0.4.1',
    styles: ['300Light', '400Regular', '500Medium', '600SemiBold', '700Bold']
  },
  {
    slug: 'figtree',
    family: 'Figtree',
    prefix: 'Figtree',
    version: '0.4.1',
    styles: [
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'outfit',
    family: 'Outfit',
    prefix: 'Outfit',
    version: '0.4.3',
    styles: [
      '100Thin',
      '200ExtraLight',
      '300Light',
      '400Regular',
      '500Medium',
      '600SemiBold',
      '700Bold',
      '800ExtraBold',
      '900Black'
    ]
  },
  {
    slug: 'ibm-plex-sans',
    family: 'IBM Plex Sans',
    prefix: 'IBMPlexSans',
    version: '0.4.1',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'ibm-plex-serif',
    family: 'IBM Plex Serif',
    prefix: 'IBMPlexSerif',
    version: '0.4.1',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'ibm-plex-mono',
    family: 'IBM Plex Mono',
    prefix: 'IBMPlexMono',
    version: '0.4.1',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'jetbrains-mono',
    family: 'JetBrains Mono',
    prefix: 'JetBrainsMono',
    version: '0.4.1',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic'
    ]
  },
  {
    slug: 'roboto-mono',
    family: 'Roboto Mono',
    prefix: 'RobotoMono',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'libre-baskerville',
    family: 'Libre Baskerville',
    prefix: 'LibreBaskerville',
    version: '0.4.3',
    styles: [
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'eb-garamond',
    family: 'EB Garamond',
    prefix: 'EBGaramond',
    version: '0.4.3',
    styles: [
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic'
    ]
  },
  {
    slug: 'josefin-sans',
    family: 'Josefin Sans',
    prefix: 'JosefinSans',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'quicksand',
    family: 'Quicksand',
    prefix: 'Quicksand',
    version: '0.4.1',
    styles: ['300Light', '400Regular', '500Medium', '600SemiBold', '700Bold']
  },
  {
    slug: 'mulish',
    family: 'Mulish',
    prefix: 'Mulish',
    version: '0.4.2',
    styles: [
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'archivo',
    family: 'Archivo',
    prefix: 'Archivo',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'bitter',
    family: 'Bitter',
    prefix: 'Bitter',
    version: '0.4.2',
    styles: [
      '100Thin',
      '100Thin_Italic',
      '200ExtraLight',
      '200ExtraLight_Italic',
      '300Light',
      '300Light_Italic',
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic',
      '800ExtraBold',
      '800ExtraBold_Italic',
      '900Black',
      '900Black_Italic'
    ]
  },
  {
    slug: 'cabin',
    family: 'Cabin',
    prefix: 'Cabin',
    version: '0.4.2',
    styles: [
      '400Regular',
      '400Regular_Italic',
      '500Medium',
      '500Medium_Italic',
      '600SemiBold',
      '600SemiBold_Italic',
      '700Bold',
      '700Bold_Italic'
    ]
  },
  {
    slug: 'heebo',
    family: 'Heebo',
    prefix: 'Heebo',
    version: '0.4.2',
    styles: [
      '100Thin',
      '200ExtraLight',
      '300Light',
      '400Regular',
      '500Medium',
      '600SemiBold',
      '700Bold',
      '800ExtraBold',
      '900Black'
    ]
  },
  {
    slug: 'noto-sans-kr',
    family: 'Noto Sans KR',
    prefix: 'NotoSansKR',
    version: '0.4.3',
    hangul: true,
    styles: [
      '100Thin',
      '200ExtraLight',
      '300Light',
      '400Regular',
      '500Medium',
      '600SemiBold',
      '700Bold',
      '800ExtraBold',
      '900Black'
    ]
  },
  {
    slug: 'noto-serif-kr',
    family: 'Noto Serif KR',
    prefix: 'NotoSerifKR',
    version: '0.4.3',
    hangul: true,
    styles: [
      '200ExtraLight',
      '300Light',
      '400Regular',
      '500Medium',
      '600SemiBold',
      '700Bold',
      '800ExtraBold',
      '900Black'
    ]
  }
]

function parseExpoStyle(dir: string): { style: string; weight: number; italic: boolean } {
  const match = /^(\d+)([A-Za-z]+?)(_Italic)?$/.exec(dir)
  if (match === null) throw new Error(`Unknown style folder: ${dir}`)

  const weight = Number(match[1])
  const italic = match[3] !== undefined
  const name = match[2]
  const style = italic ? (name === 'Regular' ? 'Italic' : `${name} Italic`) : name
  return { style, weight, italic }
}

/**
 * The Noto fonts for joined and right-to-left scripts, each in the same nine weights.
 * Compared with Figma line by line. Bengali stays at 0.4.0: later ones have the letters of a newer design.
 * Gujarati, Kannada and Malayalam are left out, because no version of the files matches Figma's.
 */
const NOTO_SCRIPTS: ExpoFamily[] = [
  ['noto-sans-arabic', 'Noto Sans Arabic', 'NotoSansArabic', '0.4.3'],
  ['noto-sans-hebrew', 'Noto Sans Hebrew', 'NotoSansHebrew', '0.4.1'],
  ['noto-sans-devanagari', 'Noto Sans Devanagari', 'NotoSansDevanagari', '0.4.2'],
  ['noto-sans-bengali', 'Noto Sans Bengali', 'NotoSansBengali', '0.4.0'],
  ['noto-sans-tamil', 'Noto Sans Tamil', 'NotoSansTamil', '0.4.3'],
  ['noto-sans-telugu', 'Noto Sans Telugu', 'NotoSansTelugu', '0.4.2'],
  ['noto-sans-thai', 'Noto Sans Thai', 'NotoSansThai', '0.4.2']
].map(([slug, family, prefix, version]) => ({
  slug,
  family,
  prefix,
  version,
  styles: [
    '100Thin',
    '200ExtraLight',
    '300Light',
    '400Regular',
    '500Medium',
    '600SemiBold',
    '700Bold',
    '800ExtraBold',
    '900Black'
  ]
}))

const URDU: ExpoFamily = {
  slug: 'noto-nastaliq-urdu',
  family: 'Noto Nastaliq Urdu',
  prefix: 'NotoNastaliqUrdu',
  version: '0.4.2',
  styles: ['400Regular', '500Medium', '600SemiBold', '700Bold']
}

const EXPO_GROUPS: FamilyGroup[] = [...EXPO_FAMILIES, ...NOTO_SCRIPTS, URDU].map((entry) => ({
  source: 'expo' as const,
  latinOnly: entry.hangul === true ? undefined : (true as const),
  families: [entry.family],
  styles: entry.styles.map((dir) => {
    const { style, weight } = parseExpoStyle(dir)
    return { style, weight }
  }),
  file: (style: string) => {
    const dir = entry.styles.find((candidate) => parseExpoStyle(candidate).style === style)
    return `https://cdn.jsdelivr.net/npm/@expo-google-fonts/${entry.slug}@${entry.version}/${dir}/${entry.prefix}_${dir}.ttf`
  },
  license: `${entry.family} · ${OFL}`
}))

type GoogleFamily = {
  dir: string
  family: string
  prefix: string
  suffixes: string[]
}

const ROMAN_9 = [
  'Thin',
  'ExtraLight',
  'Light',
  'Regular',
  'Medium',
  'SemiBold',
  'Bold',
  'ExtraBold',
  'Black'
]
const ROMAN_AND_ITALIC = ROMAN_9.flatMap((name) => [
  name,
  name === 'Regular' ? 'Italic' : `${name}Italic`
])

const GOOGLE_LATIN: GoogleFamily[] = [
  { dir: 'ofl/lato', family: 'Lato', prefix: 'Lato', suffixes: ROMAN_AND_ITALIC },
  { dir: 'ofl/poppins', family: 'Poppins', prefix: 'Poppins', suffixes: ROMAN_AND_ITALIC },
  { dir: 'ofl/firasans', family: 'Fira Sans', prefix: 'FiraSans', suffixes: ROMAN_AND_ITALIC },
  { dir: 'ofl/barlow', family: 'Barlow', prefix: 'Barlow', suffixes: ROMAN_AND_ITALIC },
  {
    dir: 'ofl/ptsans',
    family: 'PT Sans',
    prefix: 'PT_Sans-Web',
    suffixes: ['Regular', 'Italic', 'Bold', 'BoldItalic']
  },
  {
    dir: 'ofl/ptserif',
    family: 'PT Serif',
    prefix: 'PT_Serif-Web',
    suffixes: ['Regular', 'Italic', 'Bold', 'BoldItalic']
  },
  {
    dir: 'ofl/spacemono',
    family: 'Space Mono',
    prefix: 'SpaceMono',
    suffixes: ['Regular', 'Italic', 'Bold', 'BoldItalic']
  },
  {
    dir: 'ofl/inconsolata/static',
    family: 'Inconsolata',
    prefix: 'Inconsolata',
    suffixes: ['ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black']
  }
]

const WEIGHT_OF: Record<string, number> = {
  Thin: 100,
  ExtraLight: 200,
  Light: 300,
  Regular: 400,
  Medium: 500,
  SemiBold: 600,
  Bold: 700,
  ExtraBold: 800,
  Black: 900
}

function parseRomanSuffix(suffix: string): { style: string; weight: number } {
  if (suffix === 'Italic') return { style: 'Italic', weight: 400 }
  const italic = suffix.endsWith('Italic')
  const name = italic ? suffix.slice(0, -'Italic'.length) : suffix
  const weight = WEIGHT_OF[name]
  if (weight === undefined) throw new Error(`Unknown style suffix: ${suffix}`)
  return { style: italic ? `${name} Italic` : name, weight }
}

const GOOGLE_LATIN_GROUPS: FamilyGroup[] = GOOGLE_LATIN.map((entry) => ({
  source: 'google-fonts' as const,
  latinOnly: true as const,
  families: [entry.family],
  styles: entry.suffixes.map(parseRomanSuffix),
  file: (style: string) => {
    const suffix = entry.suffixes.find((candidate) => parseRomanSuffix(candidate).style === style)
    return `${GOOGLE_FONTS}/${entry.dir}/${entry.prefix}-${suffix}.ttf`
  },
  license: `${entry.family} · ${OFL}`
}))

const INTER_VERSION = 'v3.19'
const INTER_STYLES: Array<{ style: string; weight: number; file: string }> = ROMAN_9.flatMap(
  (name) => {
    const weight = WEIGHT_OF[name]
    const spaced = name.replace(/([a-z])([A-Z])/g, '$1 $2') // ExtraLight → Extra Light
    const roman = { style: spaced, weight, file: name }
    const italic =
      name === 'Regular'
        ? { style: 'Italic', weight, file: 'Italic' }
        : { style: `${spaced} Italic`, weight, file: `${name}Italic` }
    const aliases =
      spaced === name
        ? []
        : [
            { style: name, weight, file: name },
            { style: `${name} Italic`, weight, file: `${name}Italic` }
          ]
    return [roman, italic, ...aliases]
  }
)

const INTER_GROUP: FamilyGroup = {
  source: 'inter',
  latinOnly: true,
  families: ['Inter'],
  styles: INTER_STYLES.map(({ style, weight }) => ({ style, weight })),
  file: (style) => {
    const found = INTER_STYLES.find((candidate) => candidate.style === style)
    return `https://cdn.jsdelivr.net/gh/rsms/inter@${INTER_VERSION}/docs/font-files/Inter-${found?.file ?? 'Regular'}.otf`
  },
  license: `Inter · ${OFL}`,
  build: INTER_VERSION.slice(1),
  figmaBundled: true
}

export const CATALOG: CatalogEntry[] = [
  ...GROUPS,
  INTER_GROUP,
  ...GOOGLE_LATIN_GROUPS,
  ...EXPO_GROUPS
].flatMap((group) =>
  group.families.flatMap((family) =>
    group.styles.map(({ style, weight }) => ({
      family,
      style,
      weight,
      italic: style.endsWith('Italic'),
      url: group.file(style),
      license: group.license,
      source: group.source,
      hangul: group.latinOnly !== true,
      ...(group.build === undefined ? {} : { build: group.build }),
      ...(group.figmaBundled === true ? { figmaBundled: true as const } : {})
    }))
  )
)

export function looseCatalogKey(family: string, style: string): string {
  const compact = normalizeName(style)
  return `${normalizeName(staticFamily(family))}|${compact === 'regularitalic' ? 'italic' : compact}`
}

const byExact = new Map<string, CatalogEntry>()
const byNormalized = new Map<string, CatalogEntry>()
for (const entry of CATALOG) {
  const exact = `${entry.family}|${entry.style}`
  if (!byExact.has(exact)) byExact.set(exact, entry)
  const loose = looseCatalogKey(entry.family, entry.style)
  if (!byNormalized.has(loose)) byNormalized.set(loose, entry)
}

export function catalogEntry(ref: FontRef): CatalogEntry | undefined {
  return (
    byExact.get(`${ref.family}|${ref.style}`) ??
    byNormalized.get(looseCatalogKey(ref.family, ref.style)) ??
    fromGoogle(ref)
  )
}

/** The rest of Google Fonts, which is not checked file by file like the list above */
function fromGoogle(ref: FontRef): CatalogEntry | undefined {
  const found = googleFont(ref)
  if (found === undefined) return undefined
  return {
    family: ref.family,
    style: ref.style,
    ...found,
    license: `${ref.family} · Google Fonts`,
    source: 'expo',
    hangul: false
  }
}

export function outsideCatalog(refs: readonly FontRef[]): FontRef[] {
  const seen = new Set<string>()
  const out: FontRef[] = []
  for (const ref of refs) {
    const key = `${ref.family} ${ref.style}`
    if (seen.has(key)) continue
    seen.add(key)
    if (catalogEntry(ref) === undefined) out.push(ref)
  }
  return out
}

export const CATALOG_HOSTS = ['https://cdn.jsdelivr.net']
