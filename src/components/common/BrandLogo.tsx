import React, { useState, useEffect } from 'react';

export type LogoVariant = 'horizontal' | 'symbol' | 'stacked';
export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'custom';
export type LogoTheme = 'auto' | 'dark' | 'light' | 'mono';

export interface BrandLogoProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  variant?: LogoVariant;
  size?: LogoSize;
  theme?: LogoTheme;
  responsive?: boolean;
  className?: string;
  alt?: string;
}

const SIZE_STYLES: Record<LogoSize, Record<LogoVariant, string>> = {
  xs: {
    symbol: 'h-6 w-auto object-contain',
    horizontal: 'h-6 w-auto object-contain',
    stacked: 'h-10 w-auto object-contain',
  },
  sm: {
    symbol: 'h-8 w-auto object-contain',
    horizontal: 'h-8 w-auto object-contain',
    stacked: 'h-14 w-auto object-contain',
  },
  md: {
    symbol: 'h-10 w-auto object-contain',
    horizontal: 'h-10 w-auto object-contain',
    stacked: 'h-20 w-auto object-contain',
  },
  lg: {
    symbol: 'h-14 w-auto object-contain',
    horizontal: 'h-14 w-auto object-contain',
    stacked: 'h-28 w-auto object-contain',
  },
  xl: {
    symbol: 'h-20 w-auto object-contain',
    horizontal: 'h-20 w-auto object-contain',
    stacked: 'h-40 w-auto object-contain',
  },
  custom: {
    symbol: 'object-contain',
    horizontal: 'object-contain',
    stacked: 'object-contain',
  },
};

// Shared singleton theme observer so multiple BrandLogo instances never spawn duplicate observers
const themeListeners = new Set<(dark: boolean) => void>();
let sharedObserver: MutationObserver | null = null;

function subscribeSystemTheme(listener: (dark: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  themeListeners.add(listener);
  if (!sharedObserver) {
    sharedObserver = new MutationObserver(() => {
      const dark = document.documentElement.classList.contains('dark');
      themeListeners.forEach((cb) => cb(dark));
    });
    sharedObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0 && sharedObserver) {
      sharedObserver.disconnect();
      sharedObserver = null;
    }
  };
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  size = 'md',
  theme = 'auto',
  responsive = false,
  className = '',
  alt = 'Elite Track',
  ...props
}) => {
  const [isSystemDark, setIsSystemDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return true; // Default fallback
  });

  // Subscribe to shared <html>.dark observer without duplicating state
  useEffect(() => {
    setIsSystemDark(document.documentElement.classList.contains('dark'));
    return subscribeSystemTheme(setIsSystemDark);
  }, []);

  const activeTheme =
    theme === 'mono'
      ? 'mono'
      : theme === 'dark'
      ? 'dark'
      : theme === 'light'
      ? 'light'
      : isSystemDark
      ? 'dark'
      : 'light';

  const getAssetPath = (v: LogoVariant, t: 'dark' | 'light' | 'mono'): string => {
    if (t === 'mono') {
      return '/brand/elite-track-symbol-mono.png';
    }
    if (v === 'symbol') {
      return t === 'dark'
        ? '/brand/elite-track-symbol-dark.png'
        : '/brand/elite-track-symbol-light.png';
    }
    if (v === 'stacked') {
      return t === 'dark'
        ? '/brand/elite-track-stacked-dark.svg'
        : '/brand/elite-track-stacked-light.svg';
    }
    // horizontal
    return t === 'dark'
      ? '/brand/elite-track-logo-dark.svg'
      : '/brand/elite-track-logo-light.svg';
  };

  // If responsive is enabled on horizontal: render compact symbol on mobile, full horizontal on sm+
  if (responsive && variant === 'horizontal') {
    const mobileSrc = getAssetPath('symbol', activeTheme);
    const desktopSrc = getAssetPath('horizontal', activeTheme);

    return (
      <span className={`inline-flex items-center shrink-0 ${className}`}>
        <img
          src={mobileSrc}
          alt={alt}
          className={`block sm:hidden ${SIZE_STYLES[size].symbol}`}
          loading="eager"
          decoding="async"
          {...props}
        />
        <img
          src={desktopSrc}
          alt={alt}
          className={`hidden sm:block ${SIZE_STYLES[size].horizontal}`}
          loading="eager"
          decoding="async"
          {...props}
        />
      </span>
    );
  }

  const src = getAssetPath(variant, activeTheme);
  const sizeClass = SIZE_STYLES[size][variant];

  return (
    <img
      src={src}
      alt={alt}
      className={`shrink-0 ${sizeClass} ${className}`.trim()}
      loading="eager"
      decoding="async"
      {...props}
    />
  );
};
