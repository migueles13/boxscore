/** Boxscore's mark: a rotated square (the infield) with home plate cut out, drawn in hairlines. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M12 1.8 22.2 12 12 22.2 1.8 12Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 7.2 16.8 12 12 16.8 7.2 12Z" fill="var(--acc)" />
      <circle cx="12" cy="12" r="1.3" fill="var(--bg)" />
    </svg>
  )
}
