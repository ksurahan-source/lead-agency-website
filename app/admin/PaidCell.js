import { useState } from 'react';
import styles from './page.module.css';

// The number of a payment stays the same until it is saved and told, so pressing again never counts twice.
// Marks money that really came in. For people who agreed to cookies the amount is also told to Meta.
export default function PaidCell({ lead, onPaid }) {
  const [isOpen, setIsOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [paymentId, setPaymentId] = useState('');
  const open = () => { setPaymentId(crypto.randomUUID()); setAmount(''); setMessage(''); setIsOpen(true); };
  if (!isOpen) {
    return (
      <>
        {lead.paid_amount > 0 && <div><strong>{lead.paid_amount.toLocaleString('ko-KR')}원</strong></div>}
        <button type="button" className={styles.chip} onClick={open}>{lead.paid_amount > 0 ? '입금 추가' : '입금 확인'}</button>
      </>
    );
  }
  const save = async (event) => {
    event.preventDefault();
    setIsBusy(true);
    setMessage('');
    try {
      const told = await onPaid(lead.id, Number(amount.replace(/[,\s원]/g, '')), paymentId);
      if (told === false) setMessage('입금은 저장했습니다. Meta에는 알리지 못했으니 저장을 한 번 더 눌러 주세요.');
      else setIsOpen(false);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <form onSubmit={save} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <input className={styles.search} style={{ width: 110, minWidth: 0 }} inputMode="numeric" aria-label="받은 금액(원)" placeholder="50000" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
      <button type="submit" className={styles.chipActive} disabled={isBusy}>저장</button>
      <button type="button" className={styles.chip} onClick={() => setIsOpen(false)}>취소</button>
      {message && <span role="alert">{message}</span>}
    </form>
  );
}
