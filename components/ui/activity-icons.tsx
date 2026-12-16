type IconProps = { size?: number }

export function LocationMark({ size = 18 }: IconProps) {
  return (
    <svg aria-hidden="true" className="location-mark" height={size} viewBox="0 0 24 24" width={size}>
      <path
        className="location-mark__outline"
        d="M12 18c0 0 -5.14 -6 -5.14 -9.86c0 -2.84 2.3 -5.14 5.14 -5.14c2.84 0 5.14 2.3 5.14 5.14c0 3.86 -5.14 9.86 -5.14 9.86Z"
        fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" pathLength="1"
      />
      <circle className="location-mark__center" cx="12" cy="8.143" fill="currentColor" r="2.5" />
      <path className="location-mark__base" fill="currentColor" d="M12 21c3.3 0 6 -1.1 6 -2.5c0 -0.7 -0.7 -1.3 -1.8 -1.8l0.6 -0.9c2 0.8 3.2 1.9 3.2 3.2c0 2.2 -3.6 4 -8 4c-4.4 0 -8 -1.8 -8 -4c0 -1.3 1.2 -2.4 3.1 -3.2l0.6 0.9c-1 0.5 -1.7 1.1 -1.7 1.8c0 1.4 2.7 2.5 6 2.5Z" />
    </svg>
  )
}

export function ActivityStatusIcon({ tone, size = 17 }: IconProps & { tone: "sand" | "blue" | "green" }) {
  return (
    <svg aria-hidden="true" className="activity-status-icon" fill="none" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={tone === "blue" ? 1.5 : 2} viewBox="0 0 24 24" width={size}>
      {tone === "blue" ? (
        <path d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
      ) : (
        <>
          <circle className="activity-status-icon__ring" cx="12" cy="12" r="9" pathLength="1" />
          {tone === "sand" ? (
            <path className="activity-status-icon__detail" d="M9 10c0 -1.66 1.34 -3 3 -3c1.66 0 3 1.34 3 3c0 0.98 -0.47 1.85 -1.2 2.4c-0.73 0.55 -1.3 0.6 -1.8 1.6" pathLength="1" />
          ) : (
            <path className="activity-status-icon__detail" d="M12 14l-3 -3M12 14l3 -3" pathLength="1" />
          )}
          {tone === "sand" && <path className="activity-status-icon__detail" d="M12 17v0.01" pathLength="1" />}
        </>
      )}
    </svg>
  )
}
