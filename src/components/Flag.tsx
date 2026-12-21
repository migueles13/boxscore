import type { ReactNode } from 'react'
import type { CountryCode } from '@shared/leagues'

/**
 * Small SVG flags. Windows does not render flag emoji, so these are drawn by hand
 * (simplified, 3:2).
 */
export function Flag({ country, className = 'h-[14px] w-[21px]' }: { country: CountryCode; className?: string }) {
  return (
    <svg viewBox="0 0 30 20" className={`${className} shrink-0 overflow-hidden shadow-[0_0_0_1px_rgb(0_0_0/0.25)]`} role="img" aria-label={NAMES[country]}>
      {FLAGS[country]}
    </svg>
  )
}

const NAMES: Record<CountryCode, string> = {
  US: 'United States',
  JP: 'Japan',
  DO: 'Dominican Republic',
  VE: 'Venezuela',
  KR: 'South Korea',
  PR: 'Puerto Rico',
  MX: 'Mexico',
  CU: 'Cuba',
  AU: 'Australia',
  AZ: 'Arizona',
  WORLD: 'World',
  NL: 'Netherlands',
  CZ: 'Czech Republic',
  ES: 'Spain',
  DE: 'Germany',
  GB: 'Great Britain',
  CO: 'Colombia',
  TW: 'Taiwan'
}

const stripes = (n: number, a: string, b: string) =>
  Array.from({ length: n }, (_, i) => (
    <rect key={i} y={(20 / n) * i} width="30" height={20 / n + 0.05} fill={i % 2 ? b : a} />
  ))

const FLAGS: Record<CountryCode, ReactNode> = {
  CU: (
    <>
      {stripes(5, '#002A8F', '#FFFFFF')}
      <path d="M0 0 L17.3 10 L0 20 Z" fill="#CF142B" />
      <path d="M5.8 7.2 L6.5 9.3 L8.7 9.3 L6.9 10.6 L7.6 12.7 L5.8 11.4 L4 12.7 L4.7 10.6 L2.9 9.3 L5.1 9.3 Z" fill="#fff" />
    </>
  ),
  US: (
    <>
      {stripes(7, '#B22234', '#FFFFFF')}
      <rect width="13" height="10.8" fill="#3C3B6E" />
      {[2, 5, 8, 11].flatMap((x) => [2.2, 5.4, 8.6].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.75" fill="#fff" />))}
    </>
  ),
  JP: (
    <>
      <rect width="30" height="20" fill="#fff" />
      <circle cx="15" cy="10" r="6" fill="#BC002D" />
    </>
  ),
  DO: (
    <>
      <rect width="30" height="20" fill="#fff" />
      <rect width="13" height="8" fill="#002D62" />
      <rect x="17" width="13" height="8" fill="#CE1126" />
      <rect y="12" width="13" height="8" fill="#CE1126" />
      <rect x="17" y="12" width="13" height="8" fill="#002D62" />
      <circle cx="15" cy="10" r="1.3" fill="#2E7D32" />
    </>
  ),
  VE: (
    <>
      <rect width="30" height="6.7" fill="#FFCC00" />
      <rect y="6.66" width="30" height="6.7" fill="#00247D" />
      <rect y="13.33" width="30" height="6.7" fill="#CF142B" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = Math.PI * (0.15 + (0.7 * i) / 7)
        return <circle key={i} cx={15 - Math.cos(a) * 5} cy={12.6 - Math.sin(a) * 4} r="0.6" fill="#fff" />
      })}
    </>
  ),
  KR: (
    <>
      <rect width="30" height="20" fill="#fff" />
      <path d="M10 10 a5 5 0 0 1 10 0 a2.5 2.5 0 0 1 -5 0 a2.5 2.5 0 0 0 -5 0z" fill="#CD2E3A" />
      <path d="M20 10 a5 5 0 0 1 -10 0 a2.5 2.5 0 0 1 5 0 a2.5 2.5 0 0 0 5 0z" fill="#0047A0" />
      {[
        [5.5, 4.5, 34],
        [24.5, 4.5, -34],
        [5.5, 15.5, -34],
        [24.5, 15.5, 34]
      ].map(([x, y, r]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${r})`} fill="#000">
          <rect x="-2.2" y="-1.6" width="4.4" height="0.8" />
          <rect x="-2.2" y="-0.4" width="4.4" height="0.8" />
          <rect x="-2.2" y="0.8" width="4.4" height="0.8" />
        </g>
      ))}
    </>
  ),
  PR: (
    <>
      {stripes(5, '#ED0000', '#FFFFFF')}
      <path d="M0 0 L13 10 L0 20z" fill="#0050F0" />
      <path d="M4.3 7.8 l0.7 2 2.1 0 -1.7 1.3 0.6 2 -1.7 -1.2 -1.7 1.2 0.6 -2 -1.7 -1.3 2.1 0z" fill="#fff" />
    </>
  ),
  MX: (
    <>
      <rect width="10" height="20" fill="#006847" />
      <rect x="10" width="10" height="20" fill="#fff" />
      <rect x="20" width="10" height="20" fill="#CE1126" />
      <circle cx="15" cy="10" r="2.2" fill="#8C5A2B" />
    </>
  ),
  AU: (
    <>
      <rect width="30" height="20" fill="#012169" />
      <path d="M0 0 L15 10 M15 0 L0 10" stroke="#fff" strokeWidth="2" />
      <path d="M0 0 L15 10 M15 0 L0 10" stroke="#C8102E" strokeWidth="0.8" />
      <path d="M7.5 0 V10 M0 5 H15" stroke="#fff" strokeWidth="3" />
      <path d="M7.5 0 V10 M0 5 H15" stroke="#C8102E" strokeWidth="1.6" />
      <circle cx="7.5" cy="15" r="1.6" fill="#fff" />
      {[
        [22.5, 4],
        [19.5, 9],
        [25.5, 8.5],
        [22.5, 16],
        [24, 11.5]
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" fill="#fff" />
      ))}
    </>
  ),
  GB: (
    <>
      <rect width="30" height="20" fill="#012169" />
      <path d="M0 0 30 20M30 0 0 20" stroke="#fff" strokeWidth="4" />
      <path d="M0 0 30 20M30 0 0 20" stroke="#C8102E" strokeWidth="1.4" />
      <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6" />
      <path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="3.4" />
    </>
  ),
  TW: (
    <>
      <rect width="30" height="20" fill="#FE0000" />
      <rect width="15" height="10" fill="#000095" />
      <path d="M7.50 1.40 L8.04 2.97 L9.30 1.88 L8.98 3.52 L10.62 3.20 L9.53 4.46 L11.10 5.00 L9.53 5.54 L10.62 6.80 L8.98 6.48 L9.30 8.12 L8.04 7.03 L7.50 8.60 L6.96 7.03 L5.70 8.12 L6.02 6.48 L4.38 6.80 L5.47 5.54 L3.90 5.00 L5.47 4.46 L4.38 3.20 L6.02 3.52 L5.70 1.88 L6.96 2.97 Z" fill="#fff" />
      <circle cx="7.5" cy="5" r="1.9" fill="#000095" />
      <circle cx="7.5" cy="5" r="1.6" fill="#fff" />
    </>
  ),
  CO: (
    <>
      <rect width="30" height="10" fill="#FCD116" />
      <rect y="10" width="30" height="5" fill="#003893" />
      <rect y="15" width="30" height="5" fill="#CE1126" />
    </>
  ),
  AZ: (
    <>
      <rect width="30" height="20" fill="#002868" />
      {Array.from({ length: 13 }, (_, i) => {
        const a0 = Math.PI * (i / 13)
        const a1 = Math.PI * ((i + 1) / 13)
        const r = 40
        return (
          <path
            key={i}
            d={`M15 10 L${15 - Math.cos(a0) * r} ${10 - Math.sin(a0) * r} L${15 - Math.cos(a1) * r} ${10 - Math.sin(a1) * r}z`}
            fill={i % 2 ? '#FED700' : '#BF0A30'}
          />
        )
      })}
      <rect y="10" width="30" height="10" fill="#002868" />
      <path d="M15 5.5 l1.2 3.4 3.6 0 -2.9 2.2 1.1 3.4 -3 -2.1 -3 2.1 1.1 -3.4 -2.9 -2.2 3.6 0z" fill="#CE5C17" />
    </>
  ),
  NL: (
    <>
      <rect width="30" height="6.7" fill="#AE1C28" />
      <rect y="6.66" width="30" height="6.7" fill="#FFFFFF" />
      <rect y="13.33" width="30" height="6.7" fill="#21468B" />
    </>
  ),
  CZ: (
    <>
      <rect width="30" height="10" fill="#FFFFFF" />
      <rect y="10" width="30" height="10" fill="#D7141A" />
      <path d="M0 0 15 10 0 20Z" fill="#11457E" />
    </>
  ),
  ES: (
    <>
      <rect width="30" height="20" fill="#AA151B" />
      <rect y="5" width="30" height="10" fill="#F1BF00" />
      <rect x="7" y="7.5" width="3.2" height="5" fill="#AA151B" opacity="0.75" />
    </>
  ),
  DE: (
    <>
      <rect width="30" height="6.7" fill="#000000" />
      <rect y="6.66" width="30" height="6.7" fill="#DD0000" />
      <rect y="13.33" width="30" height="6.7" fill="#FFCE00" />
    </>
  ),
  WORLD: (
    <>
      <rect width="30" height="20" fill="#0B1220" />
      <circle cx="15" cy="10" r="7.5" fill="#1F4F8F" stroke="#D4AF37" strokeWidth="0.8" />
      <ellipse cx="15" cy="10" rx="3.5" ry="7.5" fill="none" stroke="#D4AF37" strokeWidth="0.6" />
      <path d="M7.5 10 H22.5 M8.6 6 H21.4 M8.6 14 H21.4" stroke="#D4AF37" strokeWidth="0.6" />
    </>
  )
}
