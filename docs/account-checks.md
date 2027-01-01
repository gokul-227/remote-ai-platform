In Security, request an email or connected account check. A provider confirmation lasts one year. Staff can reject a badge in the verification queue. These checks do not establish legal identity.

Company managers can confirm a mailbox, publish the DNS challenge or serve the exact challenge at https://their-domain/.well-known/rap-verify.txt without redirects. A mailbox confirmation lasts one year. A DNS record or file is looked up again every month by the nightly task companies.recheck_domains; if it is gone the owner is told once and the badge ends 44 days after the last success. Ask the administrator for an invitation if the domain is already claimed.

In the staff verification queue, use Revoke to withdraw a confirmation. Company revocation cancels pending challenges and records the reason.

When WorkOS returns the sign-in method during OAuth, request the account check within 15 minutes using the same session. Only the supported method is cached against a token fingerprint.

If another organization has an active confirmation for the domain, a successful check offers Ask to join for 15 minutes. Only selecting that option shares your account email with the owner. Membership still requires an invitation.

Company email links expire after 15 minutes. Shared providers and known disposable domains are refused using local lists. Update the disposable-email-domains dependency to refresh its data.
