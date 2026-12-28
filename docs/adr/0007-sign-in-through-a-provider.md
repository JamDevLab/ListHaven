# The provider confirms a person, the app that began finishes the sign-in

A server can let people sign in through an OpenID Connect provider. An account is linked with issuer and subject, only by its owner and with the password; names and email addresses are never compared, because at some providers people can change them.

The provider returns to the server, but that request signs nobody in. It passes a one-time code to the web page or the Android app, which redeems it with a secret it made at the start and never sent. The web app and the Android app thus share one path without cookies, a sign-in link sent to someone else is worth nothing, and an app that claims ListHaven's address on the phone gets a code it cannot use.

The ID token's signature is not checked. The server fetches the token itself from the provider's token endpoint over TLS, and OpenID Connect Core 3.1.3.7 accepts that instead. This is why all addresses must be `https://`, and tokens from any other way must never be accepted. Issuer, audience, expiry and nonce are checked.

An account made this way has an empty password hash, which no password matches.

**Considered options:** checking signatures with a JWT library: one more dependency for a check that TLS already covers here. Letting the callback set the session cookie: simpler for the web, but the Android app would need a second way.
