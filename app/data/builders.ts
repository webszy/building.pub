export type BuilderSort = 'recent' | 'name-asc' | 'name-desc' | 'projects'

export interface BuilderProfileLink {
  href: string
  title: string
  icon: 'i-lucide-globe' | 'i-lucide-github' | 'i-lucide-at-sign'
}

export interface BuilderRecord {
  name: string
  avatar: string
  active: boolean
  tags: string[]
  projects: number
  projectsHref: string
  profiles: BuilderProfileLink[]
  joined: string
  profileHref: string
}

export const builderFilters = [
  { label: 'All Builders', value: 'all' },
  { label: 'Web Builder', value: 'Web Builder' },
  { label: 'AI Builder', value: 'AI Builder' },
  { label: 'App Builder', value: 'App Builder' },
  { label: 'Open Source', value: 'Open Source' },
  { label: 'Indie Maker', value: 'Indie Maker' },
  { label: 'Design Builder', value: 'Design Builder' },
] as const

export const builders: BuilderRecord[] = [
  {
    name: 'Maya Lin',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuD50tknI8QVXv4i7AdvH7xaI_tymX9gOoueAn8H3RfTDUDEjI7Q5de23iK0W9SPHhbXcAdC2yYM4xBMc6XIYE9wFFpHXZ4ixmkfF3niE-ccVHiTzwiVdYQhji9UFrtd6ip7bBBBU61OdJ_XjgYP0qQ_NUBKYaGq-Ks_LhMH6XsR7IXk7TI5i13rngXHcFwaLNH13dx9WXZxXuABt4a2l3WciEmQteqaHx_9SYdsyU4',
    active: true,
    tags: ['AI Builder', 'Open Source'],
    projects: 4,
    projectsHref: '#maya-projects',
    profiles: [
      { href: '#maya-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#maya-github', title: 'GitHub', icon: 'i-lucide-github' },
      { href: '#maya-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Sep 2024',
    profileHref: '#profile-maya-lin',
  },
  {
    name: 'Julian Vance',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCh9f_gyyF_05AJo-7jH3kGlcz-8iaQuM7LvS502GdJkoHUmwh5Wd2tt9CaxN4Hikj3hQZwwz7mUwjCvKg0MxuKciePhKK3IIMt2QOWvUgCU6f73eBKUfYeFtcvkqdsJ7v8mXxU9e_AL897CUD5cHXBYQ1YIUy98vgWG5EUlfierR9r_7zlUxpzp-tkv4Wpiyv9_a_iDJRGZ8R9X6n7UfIxq6bVTvVtcWHkIksIpSE',
    active: false,
    tags: ['Indie Maker', 'Web Builder'],
    projects: 6,
    projectsHref: '#julian-projects',
    profiles: [
      { href: '#julian-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#julian-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Aug 2024',
    profileHref: '#profile-julian-vance',
  },
  {
    name: 'Elena Rostova',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuD7vl8fQwbsndMhbWBvP1d9TQXtujjbGbf9j2GKCGYpiUw6NfWYzgxFCZZQKhlC6zznpeSKDRXB7vhmj2UskwTNoNhQmmw4cZmeUCTYP5UdqqkKBvqECgxX516PPNxDSrJxKtNupmCeaAqL4O0zRYK_VgySrwGEbPYjEr8qNGobC_oiKB56mwdDDfhX4D4sHxPP_RMjibzGcfKaJLrMwWa9X5bzMH4gBgwDTqhGVJw',
    active: true,
    tags: ['Design Builder', 'Web Builder'],
    projects: 3,
    projectsHref: '#elena-projects',
    profiles: [
      { href: '#elena-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#elena-github', title: 'GitHub', icon: 'i-lucide-github' },
    ],
    joined: 'Jul 2024',
    profileHref: '#profile-elena-rostova',
  },
  {
    name: 'Sara Ortiz',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBl9rK2dTzwo9BFaxS6wUNe9b0mEG1M4h1VKG_qHnwxt-dIT5gR-vYeaxZv3XQuIl68OzDz0sspwPaPdfA4w2X1ZxNdEoze9hJx0O1JcOl2wSLLuZJ9FuTp5TOIE3kuwFuGipuWRA-SiwhRkg9xLhuB_PUdtlVAZDUNKVqwROEJ0sH4ivWJ_QcZr-ZeXWC_SUixxskexUvEe18ZKiKsfwcsaiGv6JWhyFuMIYVWnCo',
    active: false,
    tags: ['App Builder', 'Indie Maker'],
    projects: 2,
    projectsHref: '#sara-projects',
    profiles: [
      { href: '#sara-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#sara-github', title: 'GitHub', icon: 'i-lucide-github' },
      { href: '#sara-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Jun 2024',
    profileHref: '#profile-sara-ortiz',
  },
  {
    name: 'Liam Chen',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAfypScv99GjszLZcRzMDz_HMxuISm3RfbcxexLlBAQUuYLUZhKQcDsCSh6RR9EjysBIQI9sORtT9iUo70IlxGvgGn_nZYzTuDflqttUsnUg-LFsCpbHOyN-k6lXkTzb5gNFLcikcJ237PA1khR6iEuewX96i-Pu2x2fqo-eywQljkaQrSrRAkHjqJUKriiYBDi5DeyjnnQAOerytjVVJUD4yZtwJhG6nXiBF2Jkwk',
    active: false,
    tags: ['Open Source', 'AI Builder'],
    projects: 5,
    projectsHref: '#liam-projects',
    profiles: [
      { href: '#liam-github', title: 'GitHub', icon: 'i-lucide-github' },
      { href: '#liam-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'May 2024',
    profileHref: '#profile-liam-chen',
  },
  {
    name: 'Marcus Wei',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCUlPVZk5LT2TieYtxCTtPa9EsgmswnAm5OgU38-Cl31PW4ow8OdzES5iK7RbFTgYHKB13WsAGh8Cmwy69x3PTR93sXSMv3guSR_TESTVkoVA_wimVHm-cgbkX0FMUeLtM7E_Us1w4J_UtLKBC3BmTjeaodQl3Ii7N1LcRS0nB1iOf5mqhBaOVPWhDVt0mCGWoEnYrrPVvAptZczqy-1BmL-b8vJF64g7mYBb0PS-Q',
    active: false,
    tags: ['Web Builder', 'Indie Maker'],
    projects: 1,
    projectsHref: '#marcus-projects',
    profiles: [
      { href: '#marcus-site', title: 'Personal Website', icon: 'i-lucide-globe' },
    ],
    joined: 'May 2024',
    profileHref: '#profile-marcus-wei',
  },
  {
    name: 'Kenji Sato',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC9k-IPpPkz8H4C4P4n-9uwraYxTz5PfRkAzJ0zyeMeDq7Tgjz3rg0FUfh5H7UCYVA9JDhfSOIK_x_oANZApN8ZkHyd9q5d3UCEVb6x_LmsNivbHEOU-w3REpk1x-5TrPfOhKGH1WQEfs5DJTX5tr747Jw9vo1uKojeiyYMejGwN-Jsb18Z_-ogtIBaiwAkaOBF3ej6bJWv8uvKnMxSX0HvF175b9YjGXwoLBpXAQU',
    active: true,
    tags: ['AI Builder', 'Indie Maker'],
    projects: 7,
    projectsHref: '#kenji-projects',
    profiles: [
      { href: '#kenji-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#kenji-github', title: 'GitHub', icon: 'i-lucide-github' },
      { href: '#kenji-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Apr 2024',
    profileHref: '#profile-kenji-sato',
  },
  {
    name: 'Chloe Bernard',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC9JRyiOsZQNe7s2QY-yfThXEeZUOSlGVgYuwJZLXgo3M1TTfGurfjGQJa-7Ru4s17I_RTc4om3W0VYaJXZy0thwrlmxzKRgjOOTn6fVXfqZY9TA5a7qM7JcZ24VdwyEQ-PcWnGNluiP2OMvMNv8xFoGPrvwzUUbD55g0iyU7f8jjeSWMYBi6K1ACbLbKCfMtlX-O10RQKUYsu5EgWEPQPorcO28YriQ35ZLdCmpIs',
    active: false,
    tags: ['Design Builder', 'App Builder'],
    projects: 3,
    projectsHref: '#chloe-projects',
    profiles: [
      { href: '#chloe-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#chloe-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Mar 2024',
    profileHref: '#profile-chloe-bernard',
  },
  {
    name: 'David K.',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDjv9gX6EtGxjyQD7sQfau3VOqHFosH4FqptxuTDp7ELh5Am-PHKSqghf72jJrqf2xFl-in9x4QG55EzRgwBLMWEBD5Fx9zGogiPQgzFWWgl0Gk8r0_U246f75zGVihT4NHczayyhJ-j_3X9qXR0kl0n9ohqzJ-XR8HTUdsF5MTvngj9BGTrUQztEqUQjsNHPPUwuAmwNtTnOJ0-qmCJ0PqsCMXkWypWauwDsobKIQ',
    active: false,
    tags: ['Open Source', 'Web Builder'],
    projects: 8,
    projectsHref: '#david-projects',
    profiles: [
      { href: '#david-github', title: 'GitHub', icon: 'i-lucide-github' },
    ],
    joined: 'Mar 2024',
    profileHref: '#profile-david-k',
  },
  {
    name: 'Alex Rivera',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuA1ukgnyK6YFvxmvuwHbCVMHC1mxu4ggrUHJI3rCdGFr9ADqLI1J3DmwF38cVdsaPj5nKmxVFvnCyQpgStBIGt5nID4h2ySGwLKJf3bOAc4FHfiEORekdGnU4QEf3x0tRz_sBiRxQ6WE29l5gyO_D0DWrvWiXAbBA2iGSjtJQiyA4X5DLudYk5E1bGH-Wam2E_miyroDSdp7NWgDrLcoqvQ1UGT-zFAFHesvv_FFNc',
    active: true,
    tags: ['App Builder', 'AI Builder'],
    projects: 2,
    projectsHref: '#alex-projects',
    profiles: [
      { href: '#alex-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#alex-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Feb 2024',
    profileHref: '#profile-alex-rivera',
  },
  {
    name: 'Sophia Thorne',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAIcVDedNH3w8ELibOB48YPuk3RX7KhGozVZ4fWX9Hp-O0SN-nDndrYE7SZ0lJlo05sX2xijMEiASVoLHS79BcXtb1ZhiFnyO134H5Pd1oI5cRO0Oa9p9PO85xPkdsp6nfxcmLac3AftItAChGivYs6z14hBkTjVCqNlf0oKHfVUOWe5QOkqG_bXQVjirBoFooKWTXepPM4dsU9PXiU__6U5PneMrSNYkiFa_k6vWo',
    active: false,
    tags: ['Indie Maker', 'Design Builder'],
    projects: 4,
    projectsHref: '#sophia-projects',
    profiles: [
      { href: '#sophia-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#sophia-github', title: 'GitHub', icon: 'i-lucide-github' },
    ],
    joined: 'Jan 2024',
    profileHref: '#profile-sophia-thorne',
  },
  {
    name: 'Tariq Mansoor',
    avatar: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBl-BEBMj7bEX2oRQ9g3VxKdzUEfTffcU0ragVRT2suLtgeVS6eeAl53Q5h5jJW3ncEkgzFBJbgM3G3Ie0_I57KX39PNLX3SIzirXwBiSy1MjrnoZnCR5UOkYPHGIqTeUeRwZZVohIlVHxRPIC1pCO3jeCtZm3xLuA03T0b5QKL86R4dUS7hBv1ETElAgqxDakKpPwautx37CVpXG91GRAwh8zdukIXfrJoR4hhiZo',
    active: false,
    tags: ['Web Builder', 'Open Source'],
    projects: 5,
    projectsHref: '#tariq-projects',
    profiles: [
      { href: '#tariq-site', title: 'Personal Website', icon: 'i-lucide-globe' },
      { href: '#tariq-github', title: 'GitHub', icon: 'i-lucide-github' },
      { href: '#tariq-x', title: 'X Profile', icon: 'i-lucide-at-sign' },
    ],
    joined: 'Jan 2024',
    profileHref: '#profile-tariq-mansoor',
  },
]
