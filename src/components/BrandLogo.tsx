import './BrandLogo.css'

type BrandLogoProps = {
  size?: 'compact' | 'regular' | 'large'
}

/** ShopeeLin's approved Sen Vườn mark and wordmark. */
export function BrandLogo({ size = 'regular' }: BrandLogoProps) {
  return (
    <span className={`shopeelin-brand shopeelin-brand--${size}`}>
      <img
        className="shopeelin-brand__mark"
        src={`${import.meta.env.BASE_URL}shopeelin-lotus.svg`}
        alt=""
        aria-hidden="true"
      />
      <span className="shopeelin-brand__wordmark">
        <span className="shopeelin-brand__wordmark-text">Shopee<span className="shopeelin-brand__accent">Lin</span></span>
      </span>
    </span>
  )
}
