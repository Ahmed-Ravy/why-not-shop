export const BRAND = {
  name: 'WHY NOT SHOP',
  tagline: 'Digital Products & Services',
  url: 'whynotshopping.shop',
  whatsapp: '01948942202',
  whatsappHref: 'https://wa.me/8801948942202',
  telegram: '@abdurrohimridwan',
  telegramHref: 'https://t.me/abdurrohimridwan',
} as const

export const IMAGE_UPLOAD = {
  maxBytes: 2 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
}

export function validateImageFile(file: File): string | null {
  if (
    !IMAGE_UPLOAD.allowedTypes.includes(
      file.type as (typeof IMAGE_UPLOAD.allowedTypes)[number],
    )
  ) {
    return 'Only JPG, PNG or WEBP images are allowed.'
  }
  if (file.size > IMAGE_UPLOAD.maxBytes) {
    return 'Image must be 2 MB or smaller.'
  }
  return null
}
