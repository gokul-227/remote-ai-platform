# Privacy review

Public directory totals use active accounts with public profiles only. Admin counts include accounts without profiles. The directory continues to use the restricted public response schema.

Confirmed public contact defaults, legal content, security reporting and documentation to contact@remoteaiplatform.com. Confirm delivery and environment overrides before release. Local paths were generalized in documentation. Legal attribution, repository references, historical commits, operational identifiers and negative privacy tests need separate review. No account data was modified. Live email delivery, public metadata, log retention and historical cache contents remain unverified.

The owner confirmed contact@remoteaiplatform.com on 17 December. The candidate uses the website-domain address. The onboarding flow now allows leaving without creating a profile. A new profile starts private and unavailable. Publishing it requires an explicit selection. Existing profiles use partial updates and a failed lookup offers retry before editing. The browser suite tests explicit consent separately from private resume import.

Uploaded JPEG, PNG and WebP images lose embedded metadata (EXIF including GPS position, XMP, IPTC, text chunks) when stored in Files, because they can be shown publicly as profile photos, covers and post images. JPEG orientation is kept. Images uploaded before this change keep their metadata until replaced (`apps/api/app/domains/files/image_meta.py`).
