import onPaper from '../assets/brand/keel-lettings.webp';
import onNavy from '../assets/brand/keel-lettings-white.webp';

/** The Keel Lettings logo: navy on white paper, white on navy paper. The one place gold is used. The picture has a little
 *  room round it, so it is pulled back to line its first letter up with the page's own edge. */
export function Logo({ height = 40, className = '' }: { height?: number; className?: string }) {
  const size = { height, marginLeft: -Math.round(height * 0.05) };
  return (
    <>
      <img src={onPaper} alt="Keel Lettings" width={640} height={360} style={size} className={`keel-logo-paper w-auto max-w-none ${className}`} />
      <img src={onNavy} alt="Keel Lettings" width={640} height={360} style={size} className={`keel-logo-navy w-auto max-w-none ${className}`} />
    </>
  );
}
