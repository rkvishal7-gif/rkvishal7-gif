import * as simpleIcons from 'simple-icons';

// Clean 24x24 stroke/line icons used when simple-icons does not include a brand/service mark.
const CUSTOM_LINE_ICONS = {
  aws: (color) => `
    <path d="M7.2 14.5h9.1a3.2 3.2 0 0 0 .4-6.38A4.6 4.6 0 0 0 7.9 6.9a3.8 3.8 0 0 0-.7 7.6Z" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M5.5 18.2c3.8 2.4 9.2 2.4 13-.1" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M16.9 17.5l2.2.3-.6 2.1" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  ec2: (color) => `
    <rect x="6" y="6" width="12" height="12" rx="2" fill="none" stroke="${color}" stroke-width="1.8"/>
    <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" fill="none" stroke="${color}" stroke-width="1.6"/>
    <path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
  `,
  s3: (color) => `
    <ellipse cx="12" cy="6.2" rx="7" ry="2.6" fill="none" stroke="${color}" stroke-width="1.8"/>
    <path d="M5 6.2l1.6 11.4c.2 1.4 2.5 2.4 5.4 2.4s5.2-1 5.4-2.4L19 6.2" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M6.1 12.2c1.5 1.1 3.6 1.7 5.9 1.7s4.4-.6 5.9-1.7" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"/>
  `,
  iam: (color) => `
    <path d="M12 3.2l7 2.8v5.8c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-2.8Z" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="12" cy="10.2" r="2.1" fill="none" stroke="${color}" stroke-width="1.6"/>
    <path d="M8.5 15.6c.8-1.5 2-2.2 3.5-2.2s2.7.7 3.5 2.2" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/>
  `,
  vpc: (color) => `
    <rect x="3.5" y="4" width="17" height="16" rx="3" fill="none" stroke="${color}" stroke-width="1.7" stroke-dasharray="3 2.2"/>
    <circle cx="8.5" cy="9.5" r="1.7" fill="none" stroke="${color}" stroke-width="1.6"/>
    <circle cx="15.5" cy="9.5" r="1.7" fill="none" stroke="${color}" stroke-width="1.6"/>
    <circle cx="12" cy="15.5" r="1.7" fill="none" stroke="${color}" stroke-width="1.6"/>
    <path d="M10.2 9.5h3.6M9.4 11l1.7 3M14.6 11l-1.7 3" stroke="${color}" stroke-width="1.5" stroke-linecap="round"/>
  `,
  lambda: (color) => `
    <path d="M6.8 5h3.2l7.2 14h-3.1l-3.1-6.2L7.7 19H4.8l4.7-8.7L6.8 5Z" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>
    <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3" fill="none" stroke="${color}" stroke-width="1.3" opacity="0.45"/>
  `,
  cloudwatch: (color) => `
    <path d="M6.8 14.8h10a3.1 3.1 0 0 0 .4-6.16A4.5 4.5 0 0 0 8.5 7.4a3.7 3.7 0 0 0-1.7 7.4Z" fill="none" stroke="${color}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M4.5 18.8h3.2l1.6-2.8 2.2 4.3 1.9-3 1.4 1.5h4.7" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  elb: (color) => `
    <circle cx="5.2" cy="12" r="2.2" fill="none" stroke="${color}" stroke-width="1.8"/>
    <circle cx="18.6" cy="6.2" r="2" fill="none" stroke="${color}" stroke-width="1.8"/>
    <circle cx="18.6" cy="12" r="2" fill="none" stroke="${color}" stroke-width="1.8"/>
    <circle cx="18.6" cy="17.8" r="2" fill="none" stroke="${color}" stroke-width="1.8"/>
    <path d="M7.4 12h9.2M7.3 11.1L16.6 6.9M7.3 12.9l9.3 4.2" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/>
  `,
  cloudtrail: (color) => `
    <path d="M6.8 13.8h9.8a3.1 3.1 0 0 0 .4-6.16A4.5 4.5 0 0 0 8.4 6.5a3.7 3.7 0 0 0-1.6 7.3Z" fill="none" stroke="${color}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M6 17.5h5M13.5 17.5H18M8 20.5h8" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="4.5" cy="17.5" r="0.9" fill="${color}"/>
  `,
  linkedin: (color) => `
    <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3" fill="none" stroke="${color}" stroke-width="1.8"/>
    <circle cx="8.1" cy="8.1" r="1.2" fill="${color}"/>
    <path d="M8.1 10.8v5.9M12 16.7v-5.9M12 12.6c0-1.2.9-2 2.1-2 1.2 0 2.1.8 2.1 2.2v3.9" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  email: (color) => `
    <rect x="3.2" y="5.5" width="17.6" height="13" rx="2.4" fill="none" stroke="${color}" stroke-width="1.8"/>
    <path d="M4.2 6.8l7.8 5.9 7.8-5.9" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
};

function simpleIconKey(slug) {
  return 'si' + slug.charAt(0).toUpperCase() + slug.slice(1).toLowerCase();
}

export function renderIconSvg(iconId, { x = 0, y = 0, size = 28, color = '#000' } = {}) {
  const scale = size / 24;
  if (iconId?.startsWith('custom:')) {
    const customName = iconId.slice('custom:'.length);
    const fn = CUSTOM_LINE_ICONS[customName];
    if (fn) {
      return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})">${fn(color)}</g>`;
    }
  }

  const key = simpleIconKey(iconId || '');
  const icon = simpleIcons[key];
  if (icon) {
    return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})"><path d="${icon.path}" fill="${color}"/></g>`;
  }

  // Fallback square node icon if slug is unknown
  return `<g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})"><rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="${color}" stroke-width="2"/><rect x="9" y="9" width="6" height="6" rx="1" fill="${color}"/></g>`;
}
