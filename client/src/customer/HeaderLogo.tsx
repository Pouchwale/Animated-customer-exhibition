/** The customer page header logo: the plain pink brand logo. */
export function HeaderLogo() {
  // About 20% bigger than before (h-9 / sm:h-11). Very short windows (≤740px tall, e.g. a 1280×720 laptop) keep
  // the old 44px so the page still fits one screen there. The box keeps the artwork's ratio (1894×802).
  return (
    <img
      src="/logo-pink.png"
      alt="PouchWale"
      width={1894}
      height={802}
      draggable={false}
      className="block aspect-[1894/802] h-11 w-auto shrink-0 sm:h-[52px] [@media(max-height:740px)]:sm:h-11"
    />
  );
}
