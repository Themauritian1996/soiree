import React from 'react';
import { t } from '../lib/i18n';

/** Plutôt qu'un écran noir : un message et un bouton pour repartir. */
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="empty" style={{ paddingTop: 'calc(var(--safe-t) + 22vh)' }}>
        <h2 style={{ color: 'var(--tx)' }}>{t('Un écran n’a pas pu s’afficher')}</h2>
        <p className="mt12">{t('Tes données sont intactes. Recharge l’app pour continuer.')}</p>
        <button className="btn primary mt20" onClick={() => location.reload()}>{t('Recharger')}</button>
        <p className="tiny dim mt20">{this.state.err.message}</p>
      </div>
    );
  }
}
