import { Link } from 'react-router'

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Two-To 首页">
      <svg
        aria-hidden="true"
        viewBox="0 0 52 36"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M25 17C20 8 16 7 13 7C11 7 8 3 6 3L5 12C0 19 4 30 13 30C24 30 27 7 38 7C42 7 45 9 47 13C51 21 45 30 38 30C34 30 30 26 27 21M19 9L21 4L23 11" />
      </svg>
      Two-To
    </Link>
  )
}
