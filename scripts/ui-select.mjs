// Interage com os seletores visuais pelo trigger e pela opção renderizada no portal.
export async function chooseSelectValue(page, trigger, value) {
  await trigger.click();
  await page.locator(`[role="option"][data-select-value=${JSON.stringify(String(value))}]`).click();
}
