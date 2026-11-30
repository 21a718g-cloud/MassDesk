export interface SiteConfig {
  appName: string
  taglineEn: string
  versionLabel: string
  platformLabel: string
  githubRepoUrl: string | null
  releaseDownloadUrl: string | null
  author: {
    name: string
    githubUrl: string
  }
  upstreamLinks: {
    massgrave: string
    officeC2r: string
    mas: string
    cas: string
  }
}

export const siteConfig: SiteConfig = {
  appName: "MassDesk",
  taglineEn: "A desktop companion for Massgrave.",
  versionLabel: "v0.1.0",
  platformLabel: "Windows 10 / 11 (x64)",
  githubRepoUrl: "https://github.com/jauzin23/MassDesk",
  releaseDownloadUrl:
    "https://github.com/jauzin23/MassDesk/releases/latest/download/MassDesk.exe",
  author: {
    name: "jauzin23",
    githubUrl: "https://github.com/jauzin23",
  },
  upstreamLinks: {
    massgrave: "https://massgrave.dev",
    officeC2r: "https://massgrave.dev/office_c2r_links",
    mas: "https://github.com/massgravel/Microsoft-Activation-Scripts",
    cas: "https://github.com/gravesoft/CAS",
  },
}
