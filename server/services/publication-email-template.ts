type EmailContent = {
  subject: string
  preview: string
  headline: string
  emphasis: string
  description: string
  action: string
  url: string
  note: string
  consent?: { status: string, decline: string }
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export function confirmationEmail(links: { confirm: string, status: string, decline: string }) {
  return renderEmail({
    subject: 'Confirm a one-time publication alert',
    preview: 'Confirm within 24 hours to get one email if the submission is published.',
    headline: 'Get notified when it',
    emphasis: 'goes live',
    description: 'This address was added to a submission on building.pub. Confirm to receive one email if the submission is published.',
    action: 'Review and confirm',
    url: links.confirm,
    consent: links,
    note: 'If you didn’t request this, you can ignore this email. Confirming doesn’t grant ownership. You can withdraw consent before we send the update.',
  })
}

export function publicationEmail({ kind, name, url, official }: {
  kind: 'project' | 'builder profile'
  name: string
  url: string
  official: boolean
}) {
  return renderEmail({
    subject: `Your ${kind} is now live on building.pub`,
    preview: `The ${kind} is now published on building.pub.`,
    headline: name,
    emphasis: 'is live',
    description: `The ${kind} is now listed on building.pub. You can view the public page and share it with others.`,
    action: `View ${kind}`,
    url,
    note: official
      ? 'You confirmed this one-time listing notice at the public business contact verified for this project.'
      : 'You requested a one-time notification for this submission.',
  })
}

function renderEmail(content: EmailContent) {
  const { consent } = content
  const noteStyle = 'font-size:14px;line-height:21px;color:#68635d'
  const linkStyle = 'color:#754021;text-decoration:underline;text-underline-offset:3px'
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
@media only screen and (max-width:520px){
  .outer{padding:18px 10px!important}
  .paper{padding:26px 22px!important}
  .headline{font-size:28px!important;line-height:34px!important}
  .action{width:100%!important}
  .opt{display:block!important;padding:5px 0!important}
  .dot{display:none!important}
}
</style></head>
<body style="margin:0;padding:0;background:#f7f6f3">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(content.preview)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f7f6f3">
<tr><td align="center" class="outer" style="padding:40px 14px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px">
<tr><td class="paper" bgcolor="#ffffff" style="border:1px solid #e6e3dd;border-radius:16px;padding:36px 40px;font-family:Arial,Helvetica,sans-serif;color:#201e1b">
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
<td aria-hidden="true" align="center" width="32" height="32" bgcolor="#C45A1A" style="border-radius:7px;color:#ffffff;font:italic 21px/32px Georgia,'Times New Roman',serif">b</td>
<td style="padding-left:9px;font:700 19px/24px Arial,Helvetica,sans-serif;letter-spacing:-.7px;color:#201e1b">building.pub</td>
</tr></table>
<h1 class="headline" style="margin:34px 0 14px;font-size:32px;line-height:39px;letter-spacing:-1.1px;text-wrap:balance;overflow-wrap:anywhere;word-break:break-word">${escapeHtml(content.headline)} <em style="white-space:nowrap;font-family:Georgia,'Times New Roman',serif;font-weight:400;color:#a94812;letter-spacing:-.6px">${escapeHtml(content.emphasis)}</em></h1>
<p style="margin:0 0 24px;color:#514e49;font-size:16px;line-height:25px">${escapeHtml(content.description)}</p>
<table class="action" role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
<td align="center" bgcolor="#b34e12" style="border-radius:9px;mso-padding-alt:14px 24px">
<a href="${escapeHtml(content.url)}" style="display:block;padding:14px 24px;color:#ffffff;font:700 16px/20px Arial,Helvetica,sans-serif;text-decoration:none;border-radius:9px">${escapeHtml(content.action)}&nbsp; &#8594;</a>
</td></tr></table>
${consent ? `<p style="margin:12px 0 0;${noteStyle}">This link expires in <strong>24 hours</strong>.</p>` : ''}
<div style="border-top:1px solid #ece9e4;margin-top:28px;padding-top:20px">
${consent ? `<p style="margin:0 0 12px;font-size:14px;line-height:23px">
<a class="opt" href="${escapeHtml(consent.status)}" style="${linkStyle}">View submission status</a><span class="dot" style="color:#b3aca5">&nbsp; &nbsp; &middot; &nbsp; &nbsp;</span><a class="opt" href="${escapeHtml(consent.decline)}" style="${linkStyle}">Decline or withdraw consent</a></p>` : ''}
<p style="margin:0;${noteStyle}">${escapeHtml(content.note)}</p>
</div></td></tr>
<tr><td align="center" style="padding:20px 10px 0;color:#776e65;font:italic 15px/22px Georgia,'Times New Roman',serif">Every builder deserves to be seen.</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`
  return { subject: content.subject, html }
}
