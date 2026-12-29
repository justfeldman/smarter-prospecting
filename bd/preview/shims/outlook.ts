/** Microsoft's sign-in needs the installed app. The page takes Outlook's exported file instead. */
export class OutlookError extends Error {}
export type SignIn = { device: string; code: string; page: string };
const no = async (): Promise<never> => {
  throw new OutlookError("Outlook’s sign-in only works in the installed app.");
};
export const outlookAddress = async (): Promise<string | null> => null;
export const disconnectOutlook = async () => {};
export const newMessages = async () => null;
export const beginSignIn = no;
export const finishSignIn = no;
export const sendWithOutlook = no;
