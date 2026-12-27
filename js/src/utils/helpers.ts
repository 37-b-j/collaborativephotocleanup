/**
 * Helper utilities for Nextcloud integration
 */

// Nextcloud global type declarations
declare global {
  interface Window {
    OC: {
      generateUrl: (url: string, params?: Record<string, string>) => string
      getRootPath: () => string
      requestToken?: string
    }
  }
}

/**
 * Get the request token (CSRF) from Nextcloud: OC.requestToken, else the
 * data-requesttoken attribute of <head>.
 */
export function getCSRFToken(): string {
  return window.OC?.requestToken || document.head?.dataset?.requesttoken || ""
}

/**
 * Generate a Nextcloud URL for the app
 * Always uses /index.php/apps/ prefix to avoid query string loss
 * in the Apache /apps/ rewrite rule (mod_rewrite drops query params)
 */
export function generateUrl(path: string, params?: Record<string, string>): string {
  return (window.OC.getRootPath() || "") + "/index.php/apps/collaborativephotocleanup/" + path
}
