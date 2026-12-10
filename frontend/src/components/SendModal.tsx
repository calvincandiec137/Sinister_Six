import React, { useEffect, useMemo, useState } from 'react';
import type { Channel } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { check } from '../policy/check';
import { maskText } from '../shield/mask';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { Textarea } from './Field';
import { Modal } from './Modal';
import { Table } from './Table';

export interface SendModalProps {
  open: boolean;
  onClose: () => void;
  clientId: string;
  clientName: string;
  recipientContact: string;
  channel: Channel;
  threadId: string;
  initialMessage: string;
  briefId?: string;
  onSent?: () => void;
}

export const SendModal: React.FC<SendModalProps> = ({
  open,
  onClose,
  clientId,
  clientName,
  recipientContact,
  channel,
  threadId,
  initialMessage,
  briefId,
  onSent,
}) => {
  const { state, dispatch, getSentTodayCount, showToast } = useDemo();
  const [message, setMessage] = useState(initialMessage);
  const [approved, setApproved] = useState(false);

  useEffect(() => {
    if (open) {
      setMessage(initialMessage);
      setApproved(false);
    }
  }, [open, initialMessage]);

  const maskedRecipient = useMemo(
    () => maskText(recipientContact || `${clientName.toLowerCase()}.demo@example.com`, state.policy.mask).masked,
    [recipientContact, clientName, state.policy.mask]
  );

  const checkResult = useMemo(
    () =>
      check(
        message,
        {
          channel,
          connector: state.connectors[channel],
          killSwitch: state.killSwitch,
          sentTodayCount: getSentTodayCount(clientId),
          templates: state.templates,
        },
        state.policy
      ),
    [message, channel, state.connectors, state.killSwitch, getSentTodayCount, clientId, state.templates, state.policy]
  );

  const failedRules = checkResult.results.filter((r) => !r.pass);
  const canSend = checkResult.allowed && approved;

  const handleClose = () => {
    if (!checkResult.allowed && open) {
      const firstCode = failedRules[0]?.rule.split(' ')[0] ?? 'Policy';
      dispatch({
        type: 'ADD_AUDIT',
        action: `Message blocked (${firstCode})`,
        client: clientName,
        channel,
        result: 'Blocked',
      });
    }
    onClose();
  };

  const handleSend = () => {
    if (!canSend) return;
    dispatch({
      type: 'SEND_MESSAGE',
      threadId,
      clientName,
      channel,
      text: message,
      briefId,
    });
    showToast('Sent (simulated)');
    onSent?.();
    onClose();
  };

  const disabledReason = !checkResult.allowed
    ? 'Fix blocked policy rules before sending.'
    : !approved
    ? 'Tick "I have read this message" to enable sending.'
    : '';

  return (
    <Modal
      open={open}
      title="Review and send"
      onClose={handleClose}
      footer={
        <div className="stack-2" style={{ width: '100%' }}>
          <div className="row">
            <Button variant="primary" disabled={!canSend} onClick={handleSend}>
              Approve and send
            </Button>
            <Button onClick={handleClose}>Cancel</Button>
          </div>
          {disabledReason && (
            <p className="muted" style={{ fontSize: 13 }}>
              {disabledReason}
            </p>
          )}
        </div>
      }
    >
      <div className="stack-4">
        <div className="row-between">
          <div>
            <strong>To:</strong> {clientName} ({maskedRecipient})
          </div>
          <Badge tone="violet">{channel === 'gmail' ? 'Gmail' : 'WhatsApp'}</Badge>
        </div>

        <Textarea
          id="send-modal-message"
          label="Exact message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={7}
        />

        <div className="stack-2" aria-live="polite">
          <Banner tone={checkResult.allowed ? 'info' : 'danger'}>
            <strong>{checkResult.allowed ? 'Policy check: Allowed' : 'Policy check: Blocked'}</strong>
            {!checkResult.allowed && (
              <span> — {failedRules.map((r) => r.reason).join(' ')}</span>
            )}
          </Banner>

          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
              View all policy rules ({checkResult.results.filter((r) => r.pass).length}/{checkResult.results.length} passed)
            </summary>
            <div style={{ marginTop: 8 }}>
              <Table headers={['Rule', 'Status', 'Reason']} stackOnMobile={false}>
                {checkResult.results.map((r) => (
                  <tr key={r.rule}>
                    <td>{r.rule}</td>
                    <td>
                      <Badge tone={r.pass ? 'confirmed' : 'missing'}>
                        {r.pass ? 'Pass' : 'Block'}
                      </Badge>
                    </td>
                    <td>{r.reason}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </details>
        </div>

        <label className="row" style={{ cursor: 'pointer', minHeight: 44 }}>
          <input
            type="checkbox"
            checked={approved}
            onChange={(e) => setApproved(e.target.checked)}
            style={{ width: 20, height: 20 }}
          />
          <span>
            <strong>I have read this message</strong>
          </span>
        </label>
      </div>
    </Modal>
  );
};
