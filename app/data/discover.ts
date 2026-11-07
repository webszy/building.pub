export type DiscoverTone = 'primary' | 'warm' | 'secondary' | 'tertiary' | 'muted' | 'success'

export interface DiscoverBuilder {
  name: string
  role: string
  tone: DiscoverTone
  avatar: string
}

export interface DiscoverStat {
  icon: string
  value: string
  label: string
  tone: DiscoverTone
}

const avatar = {
  maya: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCsLFCxBXRHAR0pzWNHzsf-Egnx9mOAuyZaOQKkLZ6_r4jXJkUyTcQasVTRGNUjMn_dONGCDrJjPFPDN2VanpGXA4ixm5p2OuAifF2k45ElJ7q3W1P3tnRqEBbAGJaweAJpaLCbRyZgs6awBubXetCYjOImn9rSeZJb2as5XD0tmjZ5_CEC1J2za0DI-GidBXEOlJzlHnAMRLyydsj7lgp0YovQvP-Xz_KSyQy80s4',
  julian: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDWWQoWmon9u2PvzjkZ83lOx0YR4qm9ulLmpupInjZHcBlRSGDfR8efCigIDbeUIJpk8MhX0Lyyq8Y4fFfQ9c1Ab_oK5QU2NMtOCmBe4bZIQ54qHJ0hsuppWjj6FBkBNDYqYAL4Hx0y4mY2wmFXu4eATuv6QlJjUT2G5tQV6-GqDzrC0hnPxUIglCOdphr02Y5DorRSooWS_ei6_f5k5Fmk-aT7vQfcowtNkk3r5MI',
  elena: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDE1TzsXZ8-_vL15xiqrbP9xq-KWCnS9b4lbb4SScM58N7AT31K8CZDxNg_K-02QtM3YxBvpc7tcJl4_54tH5vApGTCeEmIgRAgiy6Ak-AMu1mPFqs0rO2SU0n3uJMxFjpAk5xRoUz-_IJSPO9C-AyA-Q6gf_2ET7I6GES0ttXeKHeUgN2g6C1KlDW8Wou8k8YwZBTDDd_FJB0UQYo9pqpQTZOeVd3qNqFza2RIeAI',
  sara: 'https://lh3.googleusercontent.com/aida-public/AB6AXuD3-XQ4UjCM5Q89G4DzQC5iS0ia2MKmy_Vyn9GLhfwLRrH9sd_bJdr5_tlRi6-RI5b639QawVgUHj2YxtLvlOtSlTFAIOmawCPnnDAYuOLqjkWXORrrCzM1UWeMR6srW_HD4bDNI4gF2isAWQTTuOnsLk4V_DXqT9P-AblGAD2NU2-QMCAqQ8bAPCQx8P78SZDNZ0I8jCZ_-mKKzKAWuU71XJuYw3Ba8XctkIeqlVI',
  liam: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBIWVxNBlrERIHoZMayM_NOxfvHMTKRzR7KLJSVym8L2I2Ezlyfqk2uB7d68up46hBtq33tr56DAgS-23fIqUPiHWTjIVctfhZOuAst8Pzh1J5Op28TbiTYMA8oJmOc3eLebghwZukmTSCn8cCgXnpEfD56TRYOpmzCK9vvTojIZGVf1WMMxyNbeS16z5QUa-xKksiqw8Etnpv9l9dx5jezEixd19qe-8O07oRw7Dw',
  marcus: 'https://lh3.googleusercontent.com/aida-public/AB6AXuANh_lxo5Dcc1NGtiJARR7O1tDu7ZQ0cgyr4OrG0nUcc1cBft5QyybVSf4uMwPv8HlWPwfO2tiFC8e7ySHeMc-1VfdO22IcYnO7Alt3DotborFE_MYqt3_6_BxzEcUiu9ykAMdLAGgKf0RG5jOt-WvmJebDLq4b79QDgsTjNGkIBiYatFf2v_csnxdwnGFB-ZL5tY0sOCqjCeokiVgONfWxj72Un8dzr2RgiYXy7Mg',
  kenji: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDgE0x423ddwJYhfvFaKB2i6hoYp78YB1SN-iIY4Y9uLHVzN2adHbD3YJ-7Lu4KU7hxHDfhYILDBV0BAqLT_yog7xunWFGGbakvN2Z0i19TBQxKIQjJd7TryplwfdC3FWXoty29pd1GAwckPFxIO_7LkDPv08CCKcOrJmncmFzOX9jqMAhlVLSMeiocEvwK2gtRebW-wKYC0yZtr8iNh_Otn0nEp_VugvQZjphzvp4',
  chloe: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCwl36lQ86Hmf9MnA8jD1WCbKPizZKTwWEf0QCEssqI9TCeFnugczcg09V8aYWo_oLD8-etDT8dsumMiuw06RSm9AY4yfWn8yNGmn-9kxDv51gv8YIeiiEbJ4hTGW8-GPvwznW-Vpk9n3mhNmzl_88YuRn6MJQJ4YI148WPL33wICGgFO2I95epp1WcX7GQYxkJWpkoTZxFZ_AcwrpquIdDnz4z-NYIk5RcuQBvd-w',
} as const

export function toneClass(tone: DiscoverTone) {
  const classes: Record<DiscoverTone, string> = {
    primary: 'text-stitch-primary-container',
    warm: 'text-stitch-accent-warm-deep',
    secondary: 'text-stitch-secondary',
    tertiary: 'text-stitch-tertiary',
    muted: 'text-stitch-text-muted',
    success: 'text-emerald-700',
  }
  return classes[tone]
}

export const discoverBuilders: DiscoverBuilder[] = [
  { name: 'Maya Lin', role: 'Indie Maker', tone: 'warm', avatar: avatar.maya },
  { name: 'Julian Vance', role: 'Open Source', tone: 'secondary', avatar: avatar.julian },
  { name: 'Elena Rostova', role: 'Design Builder', tone: 'tertiary', avatar: avatar.elena },
  { name: 'Sara Ortiz', role: 'AI Builder', tone: 'secondary', avatar: avatar.sara },
  { name: 'Liam Chen', role: 'Web Builder', tone: 'warm', avatar: avatar.liam },
  { name: 'Marcus Wei', role: 'Dev Tools', tone: 'muted', avatar: avatar.marcus },
  { name: 'Kenji Sato', role: 'Indie Maker', tone: 'warm', avatar: avatar.kenji },
  { name: 'Chloe Bernard', role: 'Design Builder', tone: 'tertiary', avatar: avatar.chloe },
]

export const discoverStats: DiscoverStat[] = [
  { icon: 'layers', value: '842', label: 'Total Projects', tone: 'primary' },
  { icon: 'group', value: '618', label: 'Active Builders', tone: 'secondary' },
  { icon: 'code_blocks', value: '310', label: 'Open Source Projects', tone: 'tertiary' },
  { icon: 'rocket_launch', value: '29', label: 'Launches This Week', tone: 'warm' },
]
