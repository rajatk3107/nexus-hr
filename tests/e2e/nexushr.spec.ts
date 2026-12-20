import { expect, test, type Page } from '@playwright/test';
import { execSync } from 'child_process';
import fs from 'fs';

async function loginAs(page: Page, email: string) {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill('Password123!');
  await page.getByRole('button', { name: /Sign In/i }).click();
  await page.waitForURL(/\/org\/.+/);
}

test.describe('NexusHR Full-Stack E2E Verification', () => {
  test.beforeAll(() => {
    execSync('npx tsx src/scripts/seed.ts', { stdio: 'inherit' });
  });

  test('Test 1: Super Admin switches orgs (INR <-> USD) & persists custom earning + % tax deduction', async ({
    page,
  }) => {
    await loginAs(page, 'rohan@apextech.in');
    await expect(page.getByRole('heading', { name: "Today's Overview" })).toBeVisible();
    await expect(page.getByText('Aarav Sharma')).toBeVisible();

    // Switch organization to Veloce Cloud Inc (USD)
    const orgSelect = page.getByLabel('Organization switcher');
    const veloceOption = orgSelect.locator('option', {
      hasText: 'Veloce Cloud Inc',
    });
    const veloceValue = await veloceOption.getAttribute('value');
    expect(veloceValue).toBeTruthy();
    await orgSelect.selectOption(veloceValue!);

    await expect(page.getByText('Liam Carter')).toBeVisible();
    await expect(page.getByText(/\$/).first()).toBeVisible();

    // Switch back to Apex Tech (INR)
    const apexOption = orgSelect.locator('option', {
      hasText: 'Apex Tech Pvt Ltd',
    });
    const apexValue = await apexOption.getAttribute('value');
    await orgSelect.selectOption(apexValue!);
    await expect(page.getByText('Aarav Sharma')).toBeVisible();

    // Navigate to Pay & Payslips (Payroll)
    await page.getByLabel('Sidebar').getByRole('link', { name: /Pay & Payslips/i }).click();
    await expect(
      page.getByRole('heading', { name: 'Pay & Payslips' })
    ).toBeVisible();

    // Open Salary Builder for Aarav Sharma (first Customize Salary & Tax button)
    await page
      .getByRole('button', { name: /Customize Salary & Tax/i })
      .first()
      .click();
    await expect(page.getByTestId('salary-live-preview')).toBeVisible();

    const initialNetText = await page
      .getByTestId('salary-preview-net')
      .textContent();

    // Add a custom earning (10,000) and a custom % tax deduction (2%)
    await page.getByRole('button', { name: /Custom Earning/i }).click();
    const earningNames = page.getByLabel('Earning name');
    const earningAmounts = page.getByLabel('Earning amount');
    await earningNames.last().fill('Performance Bonus');
    await earningAmounts.last().fill('10000');

    await page.getByRole('button', { name: /Custom Tax\/Ded/i }).click();
    const dedNames = page.getByLabel('Deduction name');
    const dedModes = page.getByLabel('Deduction mode');
    const dedValues = page.getByLabel('Deduction value');
    await dedNames.last().fill('Surcharge Tax');
    await dedModes.last().selectOption('percent');
    await dedValues.last().fill('2');

    // Live preview Net recalculates
    const updatedNetText = await page
      .getByTestId('salary-preview-net')
      .textContent();
    expect(updatedNetText).not.toBe(initialNetText);

    // Save changes
    await page.getByRole('button', { name: /Save Changes/i }).click();
    await expect(page.getByText('Performance Bonus')).toBeVisible();
    await expect(page.getByText(/Surcharge Tax/)).toBeVisible();

    // Verify persistence across reload
    await page.reload();
    await expect(page.getByText('Performance Bonus')).toBeVisible();
    await expect(page.getByText(/Surcharge Tax/)).toBeVisible();
  });

  test('Test 2: Punch Desk Operator UI isolation, punch in/out with Lunch Break, and route block', async ({
    page,
  }) => {
    await loginAs(page, 'desk@apextech.in');
    await expect(page).toHaveURL(/\/org\/.+\/desk/);
    await expect(
      page.getByText('Restricted Role: Punch In / Out Only')
    ).toBeVisible();

    // Verify NO salary/admin nav links or org switcher exist
    await expect(
      page.getByRole('link', { name: /Pay & Payslips/i })
    ).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Team & Docs/i })).toHaveCount(0);
    await expect(page.getByLabel('Organization switcher')).toHaveCount(0);

    // Punch Meera Iyer (APX-104) IN
    const meeraCard = page.getByTestId('desk-emp-APX-104');
    await expect(meeraCard).toBeVisible();
    await meeraCard.getByRole('button', { name: /Punch In/i }).click();

    await expect(page.getByText('Meera Iyer punched in via Desk')).toBeVisible();
    await expect(meeraCard.getByText('At work')).toBeVisible();
    await expect(page.getByText('Recent Desk Activity')).toBeVisible();
    await expect(
      page.locator('text=Meera Iyer').first()
    ).toBeVisible();

    // Punch Meera Iyer OUT with Lunch Break
    await meeraCard.getByRole('button', { name: /Punch Out/i }).click();
    await page.getByRole('button', { name: /Lunch Break/i }).click();
    await expect(
      page.getByText('Meera Iyer punched out (Lunch Break)')
    ).toBeVisible();
    await expect(meeraCard.getByText('Lunch Break')).toBeVisible();
    await expect(page.getByText(/Punched Out \(Lunch Break\)/)).toBeVisible();

    // Direct navigation to /payroll must block and redirect back to /desk
    const orgIdMatch = page.url().match(/\/org\/([^/]+)\//);
    const orgId = orgIdMatch?.[1];
    expect(orgId).toBeTruthy();

    await page.goto(`/org/${orgId}/payroll`);
    await page.waitForURL(new RegExp(`/org/${orgId}/desk`));
    await expect(
      page.getByText('Restricted Role: Punch In / Out Only')
    ).toBeVisible();
  });

  test('Test 3: Admin sees via Desk badge, resolves Missing Punch-Out, and downloads CSV + PDF', async ({
    page,
  }) => {
    await loginAs(page, 'rohan@apextech.in');

    // Open Meera Iyer's Overview Drawer from Live Floor to confirm via Desk badge
    await page.getByRole('button', { name: /Meera Iyer/i }).click();
    await expect(page.getByText(/via Desk/i)).toBeVisible();
    await page.getByLabel('Close drawer').click();

    // Resolve seeded missed clock-out (Kabir Verma) from Dashboard Alert Banner
    await expect(page.getByText(/forgot to punch out/i)).toBeVisible();
    await page.getByRole('button', { name: /Add the leaving time/i }).click();
    // A real note is required for the audit trail (no pre-filled text)
    await page.getByLabel('Admin Correction Note *').fill('Confirmed 18:00 finish with Kabir');
    await page.getByRole('button', { name: /Save Correction/i }).click();
    await expect(page.getByText(/forgot to punch out/i)).toHaveCount(0);

    // Export CSV on Attendance page
    await page.getByLabel('Sidebar').getByRole('link', { name: /Attendance & Sales/i }).click();
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export CSV/i }).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toContain('.csv');
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    const csvContent = fs.readFileSync(csvPath!, 'utf-8');
    expect(csvContent).toContain('Employee Code');
    expect(csvContent.length).toBeGreaterThan(50);

    // Download PDF Payslip on Payroll page
    await page.getByLabel('Sidebar').getByRole('link', { name: /Pay & Payslips/i }).click();
    const pdfDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /PDF Payslip/i }).first().click();
    const pdfDownload = await pdfDownloadPromise;
    expect(pdfDownload.suggestedFilename()).toContain('.pdf');
    const pdfPath = await pdfDownload.path();
    expect(pdfPath).toBeTruthy();
    const pdfBuffer = fs.readFileSync(pdfPath!);
    expect(pdfBuffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  test('Test 4: Mobile Viewport (393x852) zero horizontal overflow & drawer/bottom nav across roles', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });

    // 1. Admin Dashboard on Mobile
    await loginAs(page, 'rohan@apextech.in');
    await expect(page.getByRole('heading', { name: "Today's Overview" })).toBeVisible();
    const adminOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= 393
    );
    expect(adminOverflow).toBe(true);

    // Verify bottom nav & drawer work on mobile
    await expect(page.getByLabel('Mobile navigation')).toBeVisible();
    await page.getByLabel('Open menu').click();
    await expect(page.getByText('Add Another Company')).toBeVisible();
    await page.getByLabel('Close navigation').click();

    // Sign out via drawer
    await page.getByLabel('Open menu').click();
    await page.getByRole('button', { name: /Sign Out/i }).click();
    await page.waitForURL('/login');

    // 2. Employee Self-Service Punch Portal on Mobile
    await loginAs(page, 'aarav@apextech.in');
    await expect(page.getByText("Today's Shift Timer")).toBeVisible();
    const empOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= 393
    );
    expect(empOverflow).toBe(true);
    await expect(page.getByLabel('Mobile navigation')).toBeVisible();

    await page.getByLabel('Open menu').click();
    await page.getByRole('button', { name: /Sign Out/i }).click();
    await page.waitForURL('/login');

    // 3. Punch Desk on Mobile (no bottom nav!)
    await loginAs(page, 'desk@apextech.in');
    await expect(
      page.getByText('Today-Only Punch Station')
    ).toBeVisible();
    const deskOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= 393
    );
    expect(deskOverflow).toBe(true);
    await expect(page.getByLabel('Mobile navigation')).toHaveCount(0);
  });
});
