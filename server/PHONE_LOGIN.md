# Doctor phone login with Twilio Verify

The doctor portal uses Twilio Verify to send and check four-digit SMS codes. After approval, the server issues a Firebase custom sign-in token for the existing doctor account. The Firebase web configuration and server Admin credentials must belong to the same project.

1. Create a dedicated Twilio Verify service for GetMedConnect doctor login. Set the code length to 4 and use Twilio-generated codes. The server checks this setting before sending a code. [Twilio Verify service settings](https://www.twilio.com/docs/verify/api/service)
2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` in the server environment. For local development, put them in `server/.env`. Set the same variable names on the deployed API. Keep these values server-side.
3. Register the doctor’s mobile number and select **Create login**. Use **Link registered phone** for existing accounts after adding or changing the number. Indian ten-digit mobile numbers are normalized to +91. Enter an explicit country code for other numbers.
4. Deploy the API and doctor frontend together. Sign in using **Phone Verification** with an enabled test doctor and confirm that the SMS arrives with four digits. If Firebase’s native Phone provider is no longer used anywhere in the project, disable it in Firebase Console.

Email and password sign-in remains available. The API checks the enabled doctor account and the current registered number for SMS sign-ins. Existing temporary-password change requirements apply.
