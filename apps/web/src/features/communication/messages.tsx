'use client';

import type { ConversationDetail, ConversationEntry, MessagingOptions } from '@carenest/types';
import { Alert, Badge, Button, EmptyState, TextareaField, TextField } from '@carenest/ui';
import { startConversationSchema } from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, PanelLink } from '@/features/platform/section';
import { api, errorMessage, getData } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatDateTime, humanise } from '@/lib/format';

const MAX_BYTES = 8 * 1024 * 1024;
/** New messages are fetched this often while a conversation is open. */
const REFRESH_MS = 5_000;

function NewConversation({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const router = useRouter();
  const { href, user } = useUser();
  const family = user.assignment.role === 'GUEST';
  const options = useRecords<MessagingOptions>('conversations/options');
  if (!options.data) return null;
  const { people, departments, residents } = options.data;
  const kinds = family
    ? [{ value: 'FAMILY', label: 'The care team' }]
    : [
        { value: 'DIRECT', label: 'One colleague' },
        { value: 'GROUP', label: 'A group' },
        ...(departments.length ? [{ value: 'DEPARTMENT', label: 'A department' }] : []),
        ...(residents.length ? [{ value: 'FAMILY', label: 'A resident’s family' }] : []),
      ];
  const colleagues = people.map((p) => ({ value: p.id, label: `${p.name} · ${p.role}` }));
  const toBody = (v: Record<string, unknown>) => ({
    kind: v.kind,
    title: v.kind === 'DIRECT' ? '' : v.title,
    memberIds:
      v.kind === 'DEPARTMENT'
        ? []
        : Array.isArray(v.memberIds)
          ? v.memberIds
          : v.memberIds
            ? [v.memberIds]
            : [],
    departmentId: v.kind === 'DEPARTMENT' ? v.departmentId : null,
    residentId: v.kind === 'FAMILY' ? v.residentId : null,
    message: v.message,
  });
  return (
    <EntityDialog
      title="New message"
      submitLabel="Send"
      schema={formSchema(
        {
          kind: z.string().nullable(),
          title: z.string(),
          memberIds: z.union([z.string(), z.array(z.string())]).nullable(),
          departmentId: z.string().nullable(),
          residentId: z.string().nullable(),
          message: z.string(),
        },
        startConversationSchema,
        toBody,
      )}
      fields={[
        {
          name: 'kind',
          label: 'Write to',
          type: 'select',
          options: kinds,
          resets: ['memberIds'],
        },
        {
          name: 'memberIds',
          label: 'Colleague',
          type: 'select',
          placeholder: 'Choose a person',
          options: colleagues,
          hidden: (v) => v.kind !== 'DIRECT',
        },
        {
          name: 'memberIds',
          label: 'People',
          type: 'checks',
          options: colleagues,
          hidden: (v) => v.kind !== 'GROUP' && !(v.kind === 'FAMILY' && !family),
        },
        {
          name: 'departmentId',
          label: 'Department',
          type: 'select',
          placeholder: 'Choose a department',
          options: departments.map((d) => ({ value: d.id, label: d.name })),
          hidden: (v) => v.kind !== 'DEPARTMENT',
        },
        {
          name: 'residentId',
          label: 'About',
          type: 'select',
          placeholder: 'Choose a resident',
          options: residents.map((r) => ({ value: r.id, label: r.name })),
          hidden: (v) => v.kind !== 'FAMILY',
        },
        {
          name: 'title',
          label: 'Subject',
          hidden: (v) => v.kind === 'DIRECT',
        },
        { name: 'message', label: 'Message', type: 'textarea' },
      ]}
      defaults={{
        kind: kinds[0]!.value,
        title: '',
        memberIds: null,
        departmentId: null,
        residentId: family && residents.length === 1 ? residents[0]!.id : null,
        message: '',
      }}
      onSubmit={async (values) => {
        const result = (await save(
          'POST',
          '/conversations',
          toBody(values as Record<string, unknown>),
          'Message sent.',
        )) as { id: string };
        router.push(`${href('messages')}/${result.id}`);
      }}
      onClose={onClose}
    />
  );
}

export function Conversations() {
  const { href } = useUser();
  const [writing, setWriting] = useState(false);
  return (
    <>
      <ResourceList<ConversationEntry>
        title="Messages"
        path="conversations"
        searchLabel="Search conversations and messages"
        create={{ label: 'New message', onClick: () => setWriting(true) }}
        renderItem={(row) => (
          <>
            <div className="min-w-0 flex-1 text-sm">
              <Link
                href={`${href('messages')}/${row.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {row.title}
              </Link>
              {row.lastMessage && (
                <p className="truncate text-muted-foreground">
                  {row.lastMessage.by}: {row.lastMessage.body}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {humanise(row.kind)}
                {row.resident ? ` · ${row.resident.name}` : ''}
                {row.lastMessage ? ` · ${formatDateTime(row.lastMessage.at)}` : ''}
              </p>
            </div>
            {row.unread > 0 && <Badge tone="warning">{row.unread} unread</Badge>}
          </>
        )}
      />
      {writing && <NewConversation onClose={() => setWriting(false)} />}
    </>
  );
}

function Composer({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  // Changing the key empties the file input after sending.
  const [sent, setSent] = useState(0);
  const [problem, setProblem] = useState('');
  const post = useMutation({
    mutationFn: () => {
      if (!file) {
        return api.request(`/conversations/${id}/messages`, { method: 'POST', body: { body } });
      }
      const form = new FormData();
      form.set('body', body);
      form.set('file', file);
      return api.request(`/conversations/${id}/files`, { method: 'POST', body: form });
    },
    onSuccess: async () => {
      setBody('');
      setFile(null);
      setSent((n) => n + 1);
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
  return (
    <form
      method="post"
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!body.trim() && !file) return setProblem('Write a message or choose a file.');
        if (file && file.size > MAX_BYTES) return setProblem('Files may be at most 8 MB.');
        setProblem('');
        post.mutate();
      }}
    >
      {(problem || post.error) && (
        <Alert tone="danger">{problem || errorMessage(post.error)}</Alert>
      )}
      <TextareaField
        label="Your message"
        maxLength={4000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <TextField
          key={sent}
          label="Attach a file (PDF, PNG or JPEG)"
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          className="[&_input]:py-1.5"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <Button type="submit" loading={post.isPending}>
          Send
        </Button>
      </div>
    </form>
  );
}

export function Conversation({ id }: { id: string }) {
  const { href } = useUser();
  const conversation = useQuery({
    queryKey: ['conversations', id],
    refetchInterval: REFRESH_MS,
    queryFn: ({ signal }) => getData<ConversationDetail>(`/conversations/${id}`, signal),
  });
  return (
    <Loaded query={conversation}>
      {(data) => {
        const lastMine = data.messages.findLast((message) => message.mine);
        const readBy = lastMine
          ? data.members.filter(
              (member) =>
                member.readAt && member.readAt >= lastMine.at && member.name !== lastMine.by,
            )
          : [];
        return (
          <div className="grid gap-4">
            <PanelLink href={href('messages')}>All messages</PanelLink>
            <PageTitle
              title={data.title}
              description={data.members.map((member) => member.name).join(', ')}
            />
            {data.earlier && (
              <p className="text-sm text-muted-foreground">
                Showing the latest messages. Search the conversation list to find older ones.
              </p>
            )}
            {data.messages.length === 0 ? (
              <EmptyState title="No messages yet" />
            ) : (
              <ol aria-label="Messages in this conversation" className="grid gap-3">
                {data.messages.map((message) => (
                  <li
                    key={message.id}
                    className={`max-w-[min(40rem,92%)] rounded-xl border p-3 text-sm ${
                      message.mine ? 'justify-self-end bg-primary/10' : 'bg-surface'
                    }`}
                  >
                    <p className={`text-xs ${message.mine ? '' : 'text-muted-foreground'}`}>
                      {message.mine ? 'You' : message.by} · {formatDateTime(message.at)}
                    </p>
                    {message.body && (
                      <p className="break-words whitespace-pre-line">{message.body}</p>
                    )}
                    {message.file && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-1 max-w-full"
                        onClick={() =>
                          downloadFile(
                            `conversations/${id}/messages/${message.id}/file`,
                            message.file!.name,
                          ).catch((error) => toast.error(errorMessage(error)))
                        }
                      >
                        <Paperclip aria-hidden />
                        <span className="truncate">{message.file.name}</span>
                        <Download aria-hidden />
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {lastMine && (
              <p className="text-right text-xs text-muted-foreground">
                {readBy.length
                  ? `Read by ${readBy.map((member) => member.name).join(', ')}`
                  : 'Not read yet'}
              </p>
            )}
            <Composer id={id} />
            {data.kind !== 'DIRECT' && (
              <div>
                <ActionButton
                  label="Leave conversation"
                  path={`/conversations/${id}/leave`}
                  message="You left the conversation."
                />
              </div>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}
