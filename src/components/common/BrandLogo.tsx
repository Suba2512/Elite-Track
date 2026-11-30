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

  // Observe existing <html> dark class toggle without duplicating state
  useEffect(() => {
    const updateTheme = () => {
      setIsSystemDark(document.documentElement.classList.contains('dark'));
    };

    updateTheme();

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
          updateTheme();
        }
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => observer.disconnect();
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
      return '/brand/elite-track-symbol-mono.svg';
    }
    if (v === 'symbol') {
      return t === 'dark'
        ? '/brand/elite-track-symbol-dark.svg'
        : '/brand/elite-track-symbol-light.svg';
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
