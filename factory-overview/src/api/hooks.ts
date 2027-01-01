import { QueryClient, useMutation, useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { call, host, onChange } from './host'
import { errorToast } from '@/components/ui'
import { completeRuns } from '@/lib/runs'
import type { Guard, Proof, CodeGraph, Config, Factory, Reply, Report, RoleId, Run, RunAsk, RunList, Skill, Step } from './types'

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: false, refetchOnWindowFocus: false } } })
onChange(() => void queryClient.invalidateQueries())

export const useProject = () => useSyncExternalStore(onChange, () => host().project())

function useProjectQuery<T>(key: unknown[], read: (project: string) => Promise<T>, options: { enabled?: boolean; refetchInterval?: (data?: T) => number | false } = {}) {
  const project = useProject()
  return useQuery<T>({
    queryKey: [project, ...key],
    queryFn: () => read(project!),
    enabled: !!project && options.enabled !== false,
    refetchInterval: (q) => options.refetchInterval?.(q.state.data) ?? false,
  })
}

// Polls only while something is moving; everything else arrives through `agentide-change`.
export const useRuns = () => useProjectQuery(['runs'], async (p) => completeRuns(await call<RunList>('listRuns', p)), {
  refetchInterval: (data) => (data?.busy || data?.queue || data?.runs.some((r) => r.state === 'running') ? 10_000 : false),
})
export const useReplies = () => useProjectQuery(['replies'], (p) => call<{ replies: Reply[] }>('listReplies', p))
export const useReport = (chatId: string | null | undefined) =>
  useProjectQuery(['report', chatId], (p) => call<Report | null>('factoryReport', p, chatId), { enabled: !!chatId })
export const useProof = (chatId: string, proof: Proof, open: boolean) =>
  useProjectQuery(['proof', proof.file], (p) => call<{ image?: string; text?: string }>('runProof', p, chatId, proof.file), { enabled: open })
export const useFactory = () => useProjectQuery(['factory'], (p) => call<Factory>('getFactory', p))
export const useSteps = () => useProjectQuery(['steps'], (p) => call<Step[]>('listSteps', p))
export const useSkills = (agent: string) => useProjectQuery(['skills', agent], (p) => call<Skill[]>('listSkills', p, agent))

// Asks for the changed code to be read each time, so edits from any editor show up. Nothing is read while the page is hidden.
export const useCodeGraph = () => useProjectQuery(['code'], (p) => call<CodeGraph>('codeGraph', p, window.innerWidth > 0), {
  refetchInterval: (data) => (data && data.state !== 'available' ? 15_000 : false),
})

const changed = () => { host().settingsChanged(); return queryClient.invalidateQueries() }

type Answer = { run: Run; ask: RunAsk; yes: boolean; version?: string | null; feedback?: string }

// Yes moves the run on, and resolves when the run stops again. No sends the change back to Build with what should change, or leaves the task in Triage.
// `version` ties the answer to the change that was shown.
export function useAnswer() {
  const project = useProject()
  return useMutation({
    mutationFn: ({ run, ask, yes, version, feedback }: Answer) => {
      if (ask.kind === 'build' || ask.kind === 'contract') return call('decideBuild', project!, ask.chatId, yes)
      return call('factoryAction', project!, ask.chatId, yes ? (ask.kind === 'land' ? 'land' : run.stage) : 'reject', { version, feedback })
    },
    onError: (error) => errorToast('Your answer did not go through', error.message),
    onSettled: changed,
  })
}

// Sends the change to one more role before the decision. The same card comes back with what it said.
export function useAskRole() {
  const project = useProject()
  return useMutation({
    mutationFn: ({ ask, role, version }: { ask: RunAsk; role: RoleId; version?: string | null }) => call('factoryAction', project!, ask.chatId, 'role', { version, role }),
    onError: (error) => errorToast('The review did not start', error.message),
    onSettled: changed,
  })
}

// Text goes back to the chat as the next message. Without text the reply is only marked as read.
export function useAnswerReply() {
  const project = useProject()
  return useMutation({
    mutationFn: ({ reply, text }: { reply: Reply; text?: string }) =>
      text ? call('sendMessage', project!, reply.chatId, text) : call('readReply', project!, reply.chatId, reply.messageId, true),
    onError: (error) => errorToast('Your answer did not go through', error.message),
    onSettled: changed,
  })
}

// Yes makes a chat with a contract to approve. No puts the suggestion away for good.
export function useAnswerGuard() {
  const project = useProject()
  return useMutation({
    mutationFn: ({ guard, yes }: { guard: Guard; yes: boolean }) => call<{ chatId?: string }>('answerGuard', project!, guard.id, yes),
    onSuccess: ({ chatId }) => { if (chatId) host().openChat(chatId) },
    onError: (error) => errorToast('Your answer did not go through', error.message),
    onSettled: changed,
  })
}

export function useSaveFactory() {
  const project = useProject()
  return useMutation({
    mutationFn: ({ config, activate }: { config: Config; activate?: boolean }) => call<Factory>(activate ? 'activateFactory' : 'saveFactory', project!, config),
    onSuccess: changed,
  })
}
export function useSaveStep() {
  const project = useProject()
  return useMutation({ mutationFn: (step: Step) => call<Step>('saveStep', project!, step), onSuccess: changed })
}
export function useDeleteStep() {
  const project = useProject()
  return useMutation({ mutationFn: (id: string) => call('deleteStep', project!, id), onSuccess: changed })
}
