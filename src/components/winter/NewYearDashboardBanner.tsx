import { useState } from 'react'
import NewYearCountdown from './NewYearCountdown'

interface NewYearDashboardBannerProps {
  /** Optional override timestamp in ms for deterministic testing */
  overrideNowMs?: number
}

/**
 * Layered cinematic winter hero banner recreating the exact SAK PRIME TRAVEL winter composition:
 *  Layer 1: Main winter mountain & starry night landscape (/assets/winter/hero/winter-landscape.webp)
 *  Layer 2: Illuminated wooden snowy cabin foreground depth (/assets/winter/hero/snowy-cabin.png)
 *  Layer 3: Decorative snowy pine accents (/assets/winter/trees/pine-left.png & pine-right.png)
 *  Layer 4: Centered high-contrast New Year greeting typography
 *  Layer 5: Live second-by-second glassmorphism countdown card
 *  Layer 6: Festive wrapped Christmas gift cluster (/assets/winter/decorations/christmas-gifts.png)
 */
export default function NewYearDashboardBanner({
  overrideNowMs,
}: NewYearDashboardBannerProps) {
  const [landscapeFailed, setLandscapeFailed] = useState(false)
  const [cabinFailed, setCabinFailed] = useState(false)
  const [giftsFailed, setGiftsFailed] = useState(false)
  const [treeFailed, setTreeFailed] = useState(false)

  return (
    <section
      aria-label="Yangi yil bayram banneri"
      data-testid="new-year-hero-banner"
      className="relative overflow-hidden rounded-[22px] border border-[#3556AD]/45 bg-gradient-to-r from-[#0A173E] via-[#152E72] to-[#0B173D] shadow-[0_16px_38px_-14px_rgba(12,24,66,0.48)] min-h-[178px] lg:min-h-[196px]"
    >
      {/* Layer 1: Main Winter Mountain & Cabin Night Landscape */}
      {!landscapeFailed && (
        <img
          src="/assets/winter/hero/winter-landscape.webp"
          alt="Qorli tog'lar va qishki yog'och uy manzarasi"
          referrerPolicy="no-referrer"
          onError={() => setLandscapeFailed(true)}
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center"
        />
      )}

      {/* Layer 2: Snowy Illuminated Cabin Foreground Enhancement (Left) */}
      {!cabinFailed && (
        <img
          src="/assets/winter/hero/snowy-cabin.png"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setCabinFailed(true)}
          className="pointer-events-none select-none hidden md:block absolute left-0 bottom-0 h-[108%] w-auto max-w-[300px] xl:max-w-[345px] object-contain object-left-bottom opacity-95"
        />
      )}

      {/* Layer 3: Subtle Decorative Snowy Pine Tree Accents Framing Corners */}
      {!treeFailed && (
        <>
          <img
            src="/assets/winter/trees/pine-left.png"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setTreeFailed(true)}
            className="pointer-events-none select-none hidden lg:block absolute -left-5 -bottom-4 h-[112%] w-auto object-contain opacity-85 drop-shadow-[0_6px_18px_rgba(6,13,38,0.6)]"
          />
          <img
            src="/assets/winter/trees/pine-right.png"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setTreeFailed(true)}
            className="pointer-events-none select-none hidden sm:block absolute -right-4 -bottom-4 h-[116%] w-auto object-contain opacity-90 drop-shadow-[0_6px_22px_rgba(6,13,38,0.65)]"
          />
        </>
      )}

      {/* Measured contrast scrim across center band so heading & countdown read at >9:1 contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#09153A]/35 via-[#0E2159]/68 to-[#09153A]/35"
      />

      {/* Subtle twinkling golden ambient sparkles inside banner */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute top-6 left-[34%] w-1.5 h-1.5 rounded-full bg-amber-200/85 animate-winter-twinkle" />
        <span
          className="absolute bottom-7 left-[47%] w-1.5 h-1.5 rounded-full bg-white/80 animate-winter-twinkle"
          style={{ animationDelay: '0.9s' }}
        />
        <span
          className="absolute top-7 right-[30%] w-1.5 h-1.5 rounded-full bg-amber-300/90 animate-winter-twinkle"
          style={{ animationDelay: '1.6s' }}
        />
      </div>

      {/* Layer 4 & Layer 5: Foreground Greeting Text (Center) + Live Countdown Card (Right) */}
      <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-4 sm:gap-5 px-5 sm:px-7 lg:pl-[205px] lg:pr-[78px] xl:pl-[255px] xl:pr-[112px] 2xl:pl-[300px] 2xl:pr-[148px] py-6 lg:py-7 min-h-[178px] lg:min-h-[196px]">
        {/* Layer 4: Center New Year Greeting */}
        <div className="text-center lg:text-left max-w-xl">
          <h1 className="inline-flex flex-wrap items-center justify-center lg:justify-start gap-x-2 text-[26px] sm:text-[31px] xl:text-[35px] 2xl:text-[38px] font-extrabold leading-[1.12] tracking-tight font-display drop-shadow-[0_3px_14px_rgba(6,13,38,0.65)] text-balance">
            <span className="text-white">Yangi yil</span>
            <span className="bg-gradient-to-b from-[#FFF5BE] via-[#FFD166] to-[#F3A529] bg-clip-text text-transparent">
              muborak!
            </span>
            <img
              src="/assets/winter/trees/pine-left.png"
              alt="Yangi yil archasi"
              referrerPolicy="no-referrer"
              className="inline-block w-7 h-9 sm:w-8 sm:h-10 object-contain -mt-1 drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]"
            />
          </h1>

          <p className="mt-2 text-[13.5px] sm:text-[15px] font-medium text-blue-50/95 leading-snug drop-shadow-[0_2px_8px_rgba(6,13,38,0.6)]">
            SAK PRIME TRAVEL jamoasi bilan yangi marralar sari!
          </p>
        </div>

        {/* Layer 5: Live Glass Countdown Card */}
        <div className="shrink-0">
          <NewYearCountdown overrideNowMs={overrideNowMs} />
        </div>
      </div>

      {/* Layer 6: Wrapped Christmas Gift Boxes Foreground Right Edge */}
      {!giftsFailed && (
        <img
          src="/assets/winter/decorations/christmas-gifts.png"
          alt="Yangi yil sovg'alari"
          referrerPolicy="no-referrer"
          onError={() => setGiftsFailed(true)}
          className="pointer-events-none select-none hidden md:block absolute right-2 xl:right-3 bottom-0 w-[108px] xl:w-[134px] h-auto object-contain z-20 drop-shadow-[0_6px_14px_rgba(5,10,30,0.55)]"
        />
      )}
    </section>
  )
}
