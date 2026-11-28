import Image from 'next/image';
import photograph from '@/assets/login_background.png';

/**
 * The care photograph, cropped by `object-fit: cover`. The focal point is kept left of centre
 * and at the top, where both faces are.
 */
export function LoginBackground() {
  return (
    <Image
      src={photograph}
      alt="A caregiver sharing a smile with an elderly resident in a wheelchair"
      fill
      preload
      fetchPriority="high"
      placeholder="blur"
      quality={85}
      sizes="(min-width: 900px) and (min-aspect-ratio: 1/1) 75vw, 100vw"
      // Landscape phones crop vertically, so the focal point moves down to keep both faces.
      className="animate-fade object-cover object-[38%_0%] [@media(max-height:35rem)_and_(min-aspect-ratio:3/2)]:object-[38%_22%]"
    />
  );
}
