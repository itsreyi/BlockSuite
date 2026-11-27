export interface GeoLocation {
  country: string
  region: string
  city: string
  zip: string
  lat: number | null
  lon: number | null
  timezone: string
  isp: string
  org: string
  as: string
}
