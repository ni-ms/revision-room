import { Alert, Button, FileInput, Group, Stack, Text } from '@mantine/core'
import { Download, FileText, Upload } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { call } from '../../app/client'
import { errorMessage } from '../../lib/error-message'
import { downloadResponse, fileRequest } from './file-client'
import type { Material } from './files'

type Scope = { assignmentId: string; teamId?: string }
type MaterialsProps = Scope & { canUpload?: boolean }
type FileItem = Omit<Material, 'key'> & { id: string }

export function MaterialsPanel(props: MaterialsProps) {
  return <ScopedMaterials key={`${props.assignmentId}:${props.teamId ?? ''}`} {...props} />
}

function ScopedMaterials({ assignmentId, teamId, canUpload = false }: MaterialsProps) {
  const materials = useMaterials({ assignmentId, teamId })
  return <Stack gap="sm">
    {canUpload && <MaterialUpload teamId={teamId} onUpload={materials.upload} />}
    {materials.loading && <Text size="sm" c="dimmed" role="status">Loading teaching materials…</Text>}
    {!materials.loading && !materials.files.length && !materials.error && <Text size="sm" c="dimmed">No teaching materials yet.</Text>}
    {materials.files.map((item) => <MaterialRow key={item.id} item={item} canUpload={canUpload} downloading={materials.downloading} onDownload={materials.download} />)}
    {materials.error && <Alert color="yellow" title="Teaching materials"><Group gap="xs">
      <Text size="sm">{materials.error}</Text><Button variant="subtle" size="compact-xs" onClick={materials.refresh}>Refresh</Button>
    </Group></Alert>}
  </Stack>
}

function MaterialRow({ item, canUpload, downloading, onDownload }: {
  item: FileItem; canUpload: boolean; downloading: string | null; onDownload: (item: FileItem) => Promise<void>
}) {
  const audience = item.teamId ? 'Team' : 'Class'
  return <Group className="rr-material-file" gap="sm" justify="space-between">
    <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}><FileText size={16} color="var(--iris)" />
      <Text size="sm" className="rr-material-name">{item.name} {canUpload && <Text component="span" size="xs" c="dimmed">· {audience}</Text>}</Text>
    </Group>
    <Button variant="subtle" size="compact-sm" leftSection={<Download size={14} />} loading={downloading === item.id}
      disabled={downloading !== null} onClick={() => void onDownload(item)}>Download</Button>
  </Group>
}

function MaterialUpload({ teamId, onUpload }: { teamId?: string; onUpload: (file: File) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file) return
    setBusy(true)
    try { if (await onUpload(file)) setFile(null) }
    finally { setBusy(false) }
  }
  return <form onSubmit={(event) => void submit(event)}>
    <Group align="flex-end" gap="xs">
      <FileInput flex={1} label={teamId ? 'Add a file for this team' : 'Add a file for the class'}
        placeholder="Choose a file" value={file} onChange={setFile} clearable disabled={busy} />
      <Button type="submit" leftSection={<Upload size={15} />} loading={busy} disabled={!file} variant="light">Upload</Button>
    </Group>
  </form>
}

function useMaterials({ assignmentId, teamId }: Scope) {
  const [files, setFiles] = useState<FileItem[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    void call<FileItem[]>('materials.list', { assignmentId, teamId })
      .then((files) => { if (active) setFiles(files) })
      .catch((error) => { if (active) setError(errorMessage(error, 'Teaching materials could not be loaded.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [assignmentId, teamId, reload])

  function refresh() {
    setLoading(true)
    setError('')
    setReload((value) => value + 1)
  }

  async function upload(file: File) {
    setError('')
    try {
      const form = new FormData()
      form.set('file', file)
      const scope = new URLSearchParams({ assignmentId, ...(teamId && { teamId }) })
      await fileRequest(`/api/revision/materials?${scope}`, { method: 'POST', body: form })
      refresh()
      return true
    } catch (error) {
      setError(errorMessage(error, 'The material could not be uploaded.'))
      return false
    }
  }

  async function download(material: FileItem) {
    setDownloading(material.id)
    setError('')
    try { await downloadResponse(await fileRequest(`/api/revision/materials/${material.id}`), material.name) }
    catch (error) { setError(errorMessage(error, 'The material could not be downloaded.')) }
    finally { setDownloading(null) }
  }

  return { files, error, loading, downloading, refresh, upload, download }
}
