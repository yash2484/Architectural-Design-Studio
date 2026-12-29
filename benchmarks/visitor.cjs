// Who opens the studio in a journey, and when it is ready for them.
/** From now on every new window belongs to someone who has been here before, so the first screen stays away. `browser.stranger` opens one for somebody new. */
exports.acquaint=browser=>{
  const open=browser.newContext.bind(browser);
  browser.stranger=open;
  browser.newContext=async options=>{
    const context=await open(options);
    // Pages without storage of their own, such as about:blank, refuse this.
    await context.addInitScript(()=>{try{localStorage.setItem('plan-studio-welcomed','yes');}catch{}});
    return context;
  };
  return browser;
};
/** The plan is loaded and drawn. */
exports.opened=page=>page.locator('#element option').nth(1).waitFor({state:'attached'});
/** Presses something in the menu beside the plan's name. */
exports.planMenu=async(page,id)=>{await page.locator('#plan-options').click();await page.locator(`#${id}`).click();};
/** Presses something in the Files menu: import-plan, backup, download or recover. */
exports.filesMenu=async(page,id)=>{await page.locator('#files').click();await page.locator(`#${id}`).click();};
/** On a phone the properties are in a sheet at the bottom. Opens or closes it. In a wider window they are always there. */
exports.sheet=async(page,on=true)=>{const sheet=page.locator('#sheet');if(await sheet.isVisible()&&(await sheet.getAttribute('aria-expanded')==='true')!==on)await sheet.tap();};
