import { Alert, Button, Group, Stack, Text } from '@mantine/core'
import { useCheckout } from 'deepspace'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { errorMessage } from '../../lib/error-message'
import { oneTimeProducts, type ProductId } from './products'

export function PaidInviteSeat({ productId, token, onClaim }: { productId: ProductId; token: string; onClaim: () => Promise<void> }) {
  const checkout = useCheckout({ productId })
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState('')
  const offer = oneTimeProducts.find((product) => product.productId === productId)
  const [search] = useSearchParams()
  const returnedFromCheckout = search.get('checkout') === 'returned'
  const pendingConnect = checkout.errorCode === 'owner_connect_not_ready'
  const pendingPayment = returnedFromCheckout && !checkout.owned

  async function proceedWithSeat() {
    setBusy(true)
    setLocalError('')
    try {
      if (checkout.owned) await onClaim()
      else {
        const returnUrl = new URL('/home', window.location.origin)
        returnUrl.searchParams.set('invite', token)
        await checkout.chargeOnce({ productId, returnUrl: returnUrl.href, cancelUrl: returnUrl.href })
      }
    } catch (error) {
      if (checkout.owned) setLocalError(errorMessage(error, 'The seat could not be claimed. Try again.'))
      // The checkout hook exposes its own typed error and human message.
    } finally {
      setBusy(false)
    }
  }

  return <Stack gap="sm">
    {offer && <Text size="sm" fw={600}>{offer.name} · US${(offer.amountCents / 100).toFixed(2)}</Text>}
    <Group>
      <Button onClick={() => void proceedWithSeat()} loading={busy || checkout.isLoading} disabled={pendingConnect || pendingPayment}>
        {checkout.owned ? 'Claim paid seat' : 'Continue to Stripe Checkout'}
      </Button>
      <Button onClick={() => void checkout.refresh()} variant="subtle" disabled={busy || checkout.isLoading}>Refresh payment status</Button>
    </Group>
    <CheckoutNotice pendingConnect={pendingConnect} confirming={pendingPayment && !checkout.isLoading} error={localError || checkout.error} />
  </Stack>
}

function CheckoutNotice({ pendingConnect, confirming, error }: { pendingConnect: boolean; confirming: boolean; error: string | null }) {
  if (pendingConnect) return <Alert color="yellow" title="Stripe Connect setup pending">Ask the app owner to complete Stripe Connect in the DeepSpace Earnings dashboard and enable both charges and payouts.</Alert>
  if (error) return <Alert color="red">{error}</Alert>
  return confirming ? <Alert color="blue">Stripe is confirming your purchase. Refresh payment status in a moment to claim your seat.</Alert> : null
}
