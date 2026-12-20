// During a chapter change the hiring dialog waits for the cinematic to close.
// Target its skip control specifically so Escape cannot close another screen.
export async function skipCampaignCinematic(page){
 const skip=page.locator('body > canvas[aria-label="Saltar cinemática"], body > canvas[aria-label="Skip cinematic"], .campaign-cinema__skip');
 if(!await skip.isVisible())return false;
 await skip.press('Escape',{timeout:2000});
 return true;
}
