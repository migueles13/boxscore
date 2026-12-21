import type { LeagueId } from '@shared/leagues'
import type { TeamRef } from '@shared/types'
import { logoSources } from '../../services/logoSources'
import { CUBA_BASE } from './parse'

/** The provinces' teams (site slug -> name with its accents, abbreviation). Older ones included. */
const TEAMS: Record<string, { name: string; abbreviation: string }> = {
  artemisa: { name: 'Artemisa', abbreviation: 'ART' },
  camaguey: { name: 'Camagüey', abbreviation: 'CMG' },
  'ciego-de-avila': { name: 'Ciego de Ávila', abbreviation: 'CAV' },
  cienfuegos: { name: 'Cienfuegos', abbreviation: 'CFG' },
  granma: { name: 'Granma', abbreviation: 'GRA' },
  guantanamo: { name: 'Guantánamo', abbreviation: 'GTM' },
  holguin: { name: 'Holguín', abbreviation: 'HOL' },
  industriales: { name: 'Industriales', abbreviation: 'IND' },
  'isla-de-la-juventud': { name: 'Isla de la Juventud', abbreviation: 'IJV' },
  'las-tunas': { name: 'Las Tunas', abbreviation: 'LTU' },
  matanzas: { name: 'Matanzas', abbreviation: 'MTZ' },
  mayabeque: { name: 'Mayabeque', abbreviation: 'MAY' },
  'pinar-del-rio': { name: 'Pinar del Río', abbreviation: 'PRI' },
  'santi-spiritus': { name: 'Sancti Spíritus', abbreviation: 'SSP' },
  'santiago-de-cuba': { name: 'Santiago de Cuba', abbreviation: 'SCU' },
  'villa-clara': { name: 'Villa Clara', abbreviation: 'VCL' },
  'la-habana': { name: 'La Habana', abbreviation: 'LHA' },
  metropolitanos: { name: 'Metropolitanos', abbreviation: 'MET' }
}

export const cubaTeamId = (slug: string): string => `cuba-${slug}`
export const slugOfTeamId = (id: string): string | null => /^cuba-([a-z0-9-]+)$/.exec(id)?.[1] ?? null

/** A team as the app shows it. The logo is the site's (40 px JPG); colours come from it. */
export function cubaTeam(league: LeagueId, slug: string, abbreviation?: string, name?: string): TeamRef {
  const known = TEAMS[slug]
  const id = cubaTeamId(slug)
  const logoUrl = `${CUBA_BASE}/data/baseballteams/${slug}.jpg`
  logoSources.register(id, logoUrl)
  const label = known?.name ?? name ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  return {
    id,
    league,
    name: label,
    shortName: label,
    abbreviation: known?.abbreviation ?? abbreviation ?? slug.slice(0, 3).toUpperCase(),
    locationName: label,
    logoUrl
  }
}
