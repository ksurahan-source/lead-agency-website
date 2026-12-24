import styles from './page.module.css';

const COLUMNS = [['loads', '열어 봄'], ['visits', '동의한 방문'], ['contacts', '연락 누름'], ['leads', '접수'], ['signups', '가입'], ['paid', '입금'], ['money', '받은 돈']];

export default function AdResults({ ads }) {
  return (
    <div className={styles.tableCard} style={{ marginBottom: 24 }}>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead><tr><th>캠페인</th><th>광고</th>{COLUMNS.map(([key, name]) => <th key={key} style={{ textAlign: 'right' }}>{name}</th>)}</tr></thead>
          <tbody>
            {ads.map((row) => (
              <tr key={`${row.campaign} ${row.ad}`}>
                <td>{row.campaign ?? '동의하지 않은 손님'}{row.campaign === '' && '광고 아님'}</td>
                <td>{row.ad || '—'}</td>
                {COLUMNS.map(([key]) => <td key={key} style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{row[key].toLocaleString('ko-KR')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ads.length === 0 && <div className={styles.empty}><div className={styles.emptyTitle}>아직 센 방문이 없습니다</div></div>}
    </div>
  );
}
