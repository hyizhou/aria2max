// 添加任务接口对自定义文件名（out）的校验测试
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import * as path from 'node:path'

type Aria2Client = typeof import('../src/server/config/aria2')['default']
type TaskMetaService = typeof import('../src/server/services/taskMetaService')['default']
type TaskController = typeof import('../src/server/controllers/taskController')['default']

const generatedConfigPath = path.join(__dirname, '../src/config.json')
const configExistedBeforeTests = existsSync(generatedConfigPath)

process.on('exit', () => {
  if (!configExistedBeforeTests) {
    rmSync(generatedConfigPath, { force: true })
  }
})

let aria2Client: Aria2Client
let taskMetaService: TaskMetaService
let taskController: TaskController
let originalAddTask: Aria2Client['addTask']
let originalRecordCreated: TaskMetaService['recordCreated']

interface RecordedCall {
  uri: string | string[]
  options: Record<string, string | number>
}

let recordedCalls: RecordedCall[] = []

before(async () => {
  const aria2Module = await import('../src/server/config/aria2')
  const metaModule = await import('../src/server/services/taskMetaService')
  const controllerModule = await import('../src/server/controllers/taskController')
  aria2Client = aria2Module.default
  taskMetaService = metaModule.default
  taskController = controllerModule.default
  originalAddTask = aria2Client.addTask
  originalRecordCreated = taskMetaService.recordCreated
})

after(() => {
  aria2Client.addTask = originalAddTask
  taskMetaService.recordCreated = originalRecordCreated
})

function stubAria2(): void {
  recordedCalls = []
  aria2Client.addTask = async (uri, options = {}) => {
    recordedCalls.push({ uri, options })
    return 'gid-1'
  }
  taskMetaService.recordCreated = () => {}
}

interface FakeResponse {
  statusCode: number
  body: unknown
}

async function callAddTask(body: Record<string, unknown>): Promise<FakeResponse> {
  const response: FakeResponse = { statusCode: 200, body: undefined }
  const res = {
    status(code: number) {
      response.statusCode = code
      return this
    },
    json(payload: unknown) {
      response.body = payload
      return this
    }
  }
  await taskController.addTask({ body } as never, res as never)
  return response
}

describe('taskController.addTask out option', () => {
  it('passes a valid custom file name through to aria2', async () => {
    stubAria2()
    const response = await callAddTask({ uri: 'https://example.com/a.zip', options: { out: 'renamed.zip' } })

    assert.equal(response.statusCode, 201)
    assert.equal((response.body as { gid: string }).gid, 'gid-1')
    assert.deepEqual(recordedCalls, [
      { uri: 'https://example.com/a.zip', options: { out: 'renamed.zip' } }
    ])
  })

  it('accepts Unicode names and an omitted or empty out option', async () => {
    stubAria2()
    await callAddTask({ uri: 'https://example.com/a.zip', options: { out: '电影 [2026].mkv' } })
    await callAddTask({ uri: 'https://example.com/a.zip', options: { dir: '/downloads' } })
    await callAddTask({ uri: 'https://example.com/a.zip', options: { out: '' } })
    await callAddTask({ uri: 'https://example.com/a.zip' })

    assert.equal(recordedCalls.length, 4)
  })

  it('trims surrounding whitespace from the file name before passing it to aria2', async () => {
    stubAria2()
    const response = await callAddTask({ uri: 'https://example.com/a.zip', options: { out: '  renamed.zip  ' } })

    assert.equal(response.statusCode, 201)
    assert.deepEqual(recordedCalls, [
      { uri: 'https://example.com/a.zip', options: { out: 'renamed.zip' } }
    ])
  })

  it('rejects path separators, relative components and control characters with 400', async () => {
    stubAria2()
    for (const out of ['../escape.zip', 'folder/file.zip', 'folder\\file.zip', '..', 'bad\nname.zip', '   ']) {
      const response = await callAddTask({ uri: 'https://example.com/a.zip', options: { out } })
      assert.equal(response.statusCode, 400, `expected 400 for ${JSON.stringify(out)}`)
      assert.equal((response.body as { error: { code: number } }).error.code, 400)
    }
    assert.equal(recordedCalls.length, 0)
  })

  it('rejects a non-string out option with 400', async () => {
    stubAria2()
    const response = await callAddTask({ uri: 'https://example.com/a.zip', options: { out: 123 } })

    assert.equal(response.statusCode, 400)
    assert.equal(recordedCalls.length, 0)
  })
})
