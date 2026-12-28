import Image from "next/image";

/** Dark letters on light surfaces, white letters in the dark theme. */
export function Logo({ className = "h-4 w-auto" }: { className?: string }) {
  return (
    <>
      <Image src="/kairos-logo-dark.png" alt="Kairos" width={702} height={76} priority className={`${className} dark:hidden`} />
      <Image src="/kairos-logo.png" alt="Kairos" width={702} height={76} priority className={`${className} hidden dark:block`} />
    </>
  );
}
