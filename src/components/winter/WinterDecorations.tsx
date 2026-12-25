import { useState } from 'react'

interface WinterDecorationsProps {
  isDark?: boolean
}

/**
 * Page-wide transparent raster winter decorations matching the SAK PRIME TRAVEL reference:
 *  - Full-width soft snowy bottom foreground (/assets/winter/decorations/snow-bottom.png)
 *  - Lower-left snow-covered evergreen pine branches (/assets/winter/trees/snowy-branches.png)
 *  - Lower-right charming 3D snowman with wrapped gifts & snowy spruce (/assets/winter/characters/snowman.png)
 *
 * Strictly pointer-events-none and carefully layered so no interactive button, table row,
 * chart tooltip, or navigation link is ever obstructed.
 */
export default function WinterDecorations({ isDark = false }: WinterDecorationsProps) {
  const [snowmanFailed, setSnowmanFailed] = useState(false)
  const [branchesFailed, setBranchesFailed] = useState(false)
  const [snowBottomFailed, setSnowBottomFailed] = useState(false)

  return (
    <div
      aria-hidden="true"
      data-testid="winter-decorations"
      className="pointer-events-none select-none fixed inset-x-0 bottom-0 z-[15] overflow-hidden"
    >
      {/* Snowy bottom ground foreground edge */}
      {!snowBottomFailed && (
        <img
          src="/assets/winter/decorations/snow-bottom.png"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setSnowBottomFailed(true)}
          className={
            isDark
              ? 'w-full h-[54px] sm:h-[68px] object-cover object-bottom opacity-35 block'
              : 'w-full h-[54px] sm:h-[68px] object-cover object-bottom opacity-95 block'
          }
        />
      )}

      {/* Lower-left snow-covered pine branches & holly at sidebar/workspace corner */}
      {!branchesFailed && (
        <img
          src="/assets/winter/trees/snowy-branches.png"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBranchesFailed(true)}
          className="hidden lg:block fixed -bottom-3 left-[128px] xl:left-[145px] w-[195px] xl:w-[225px] h-auto object-contain opacity-95 drop-shadow-[0_6px_16px_rgba(9,18,45,0.28)]"
        />
      )}

      {/* Lower-right 3D Snowman with wrapped gifts & snowy spruce */}
      {!snowmanFailed && (
        <img
          src="/assets/winter/characters/snowman.png"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setSnowmanFailed(true)}
          className="hidden lg:block fixed bottom-0 right-1 xl:right-2.5 w-[132px] xl:w-[162px] 2xl:w-[186px] h-auto object-contain drop-shadow-[0_10px_22px_rgba(12,24,62,0.22)]"
        />
      )}
    </div>
  )
}
