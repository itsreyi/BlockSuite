import type { JSX, SVGProps } from 'react'

// Discord mark (lucide dropped brand icons, so this is inline). Uses
// currentColor so it inherits the button's text color.
export function DiscordIcon({ size = 18, ...props }: { size?: number } & SVGProps<SVGSVGElement>): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path d="M20.317 4.369A19.79 19.79 0 0 0 15.432 3a13.6 13.6 0 0 0-.617 1.27 18.27 18.27 0 0 0-5.63 0A13 13 0 0 0 8.56 3a19.74 19.74 0 0 0-4.886 1.37C.533 9.046-.32 13.6.099 18.09a19.9 19.9 0 0 0 6.063 3.058c.492-.672.93-1.386 1.307-2.134a12.9 12.9 0 0 1-2.06-.99c.173-.127.342-.26.505-.395a14.2 14.2 0 0 0 12.173 0c.165.14.334.272.505.395-.656.389-1.349.72-2.064.991.377.747.814 1.461 1.307 2.133a19.84 19.84 0 0 0 6.067-3.057c.492-5.21-.838-9.723-3.525-13.724ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.42 0-1.332.955-2.42 2.157-2.42 1.21 0 2.176 1.097 2.157 2.42 0 1.335-.955 2.42-2.157 2.42Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.42 0-1.332.955-2.42 2.157-2.42 1.21 0 2.176 1.097 2.157 2.42 0 1.335-.946 2.42-2.157 2.42Z" />
    </svg>
  )
}
