/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import { Img, Link, Text } from 'npm:@react-email/components@0.0.22'

const SITE_URL = 'https://easymorte.co.il'
const LOGO_URL = 'https://easymorte.co.il/email-logo.png'
const EMAIL = 'info@easymorte.co.il'
const PHONE = '055-996-1997'
const PHONE_TEL = 'tel:+972559961997'

export function EmailSignature() {
  return (
    <>
      <Text style={rule}>&nbsp;</Text>
      <Img src={LOGO_URL} alt="Easy Morte" width="140" style={{ margin: '0 0 8px' }} />
      <Text style={line}><strong>שירות לקוחות | Easy Morte</strong></Text>
      <Text style={line}>
        📞 <Link href={PHONE_TEL} style={plain}>{PHONE}</Link>
      </Text>
      <Text style={line}>
        ✉️ <Link href={`mailto:${EMAIL}`} style={mail}>{EMAIL}</Link>
      </Text>
      <Text style={line}>
        🌐 <Link href={SITE_URL} style={mail}>easymorte.co.il</Link>
      </Text>
    </>
  )
}

const rule = {
  borderTop: '1px solid #eee',
  margin: '24px 0 16px',
  fontSize: '1px',
  lineHeight: '1px',
  color: '#ffffff',
}
const line = {
  fontSize: '14px',
  color: '#333333',
  lineHeight: '1.6',
  margin: '0 0 4px',
  textAlign: 'right' as const,
}
const plain = { color: '#333333', textDecoration: 'none' }
const mail = { color: '#1a73e8', textDecoration: 'underline' }
