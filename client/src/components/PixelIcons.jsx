export function PixelBloodDrop({ size = 16, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`pixel-icon ${className}`}
    >
      <rect x="7" y="1" width="2" height="2" fill="currentColor" />
      <rect x="6" y="3" width="4" height="2" fill="currentColor" />
      <rect x="5" y="5" width="6" height="2" fill="currentColor" />
      <rect x="4" y="7" width="8" height="4" fill="currentColor" />
      <rect x="5" y="11" width="6" height="2" fill="currentColor" />
      <rect x="6" y="13" width="4" height="2" fill="currentColor" />
      <rect x="6" y="8" width="2" height="2" fill="#FFF0DC" fillOpacity="0.65" />
    </svg>
  );
}

export function PixelHeart({ size = 20, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`pixel-icon ${className}`}
    >
      <rect x="2" y="3" width="4" height="2" fill="currentColor" />
      <rect x="10" y="3" width="4" height="2" fill="currentColor" />
      <rect x="1" y="5" width="6" height="3" fill="currentColor" />
      <rect x="9" y="5" width="6" height="3" fill="currentColor" />
      <rect x="2" y="8" width="12" height="2" fill="currentColor" />
      <rect x="4" y="10" width="8" height="2" fill="currentColor" />
      <rect x="6" y="12" width="4" height="2" fill="currentColor" />
      <rect x="7" y="14" width="2" height="1" fill="currentColor" />
      <rect x="3" y="5" width="2" height="2" fill="#FFF0DC" fillOpacity="0.6" />
    </svg>
  );
}
