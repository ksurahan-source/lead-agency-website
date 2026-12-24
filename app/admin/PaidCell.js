import { useState } from 'react';
import styles from './page.module.css';

const PAID = ['paid', 'converted'];

// Marks money that really came in. For people who agreed to cookies the amount is also told to Meta.
export default function PaidCell({ lead, onPaid }) {
  const [isOpen, setIsOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  if (PAID.includes(lead.status) && lead.paid_amount) return <strong>{lead.paid_amount.toLocaleString('ko-KR')}원</strong>;
  if (!isOpen) return <button type="button" className={styles.chip} onClick={() => setIsOpen(true)}>입금 확인</button>;
  const save = async (event) => {
    event.preventDefault();
    setIsBusy(true);
    setMessage('');
    try {
      await onPaid(lead.id, Number(amount.replace(/[,\s원]/g, '')));
      setIsOpen(false);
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
