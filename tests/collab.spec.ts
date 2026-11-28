import { expect, loadAllTestAccounts, test, type MultiplayerUser } from 'deepspace/testing'
import type { Assignment, Dashboard } from '../src/shared'

const usableTestAccounts = loadAllTestAccounts().length
test.skip(usableTestAccounts < 2, 'This specification needs two usable DeepSpace test accounts. See `npx deepspace test accounts list --usable`.')

test('signing out of one workspace session leaves the other signed in', async ({ users }) => {
  const [learner, teammate] = await users(2)
  await Promise.all([learner.page.goto('/home'), teammate.page.goto('/home')])

  const learnerAccount = learner.page.getByRole('button', { name: /^Account for / })
  const teammateAccount = teammate.page.getByRole('button', { name: /^Account for / })
  await expect(learnerAccount).toBeVisible()
  await expect(teammateAccount).toBeVisible()

  await learnerAccount.click()
  await learner.page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(learner.page.getByRole('button', { name: 'Sign in with DeepSpace' })).toBeVisible()
  await teammate.page.reload()
  await expect(teammateAccount).toBeVisible()
})

test('the authenticated teaching materials action is registered', async ({ users }) => {
  const [learner] = await users(1)
  const tokenResponse = await learner.page.request.post('/api/auth/token', { headers: { 'Content-Type': 'application/json' } })
  expect(tokenResponse.ok()).toBe(true)
  const { token } = await tokenResponse.json() as { token: string }
  expect(token).toBeTruthy()

  const materials = await learner.page.request.post('/api/actions/materials.list', {
    headers: { Authorization: `Bearer ${token}` },
    data: { assignmentId: crypto.randomUUID() },
  })
  expect(materials.status()).toBe(404)
  expect(await materials.json()).toMatchObject({ success: false, error: 'This assignment is unavailable.' })
})

async function signedInActions(user: MultiplayerUser) {
  const tokenResponse = await user.page.request.post('/api/auth/token', { headers: { 'Content-Type': 'application/json' } })
  expect(tokenResponse.ok()).toBe(true)
  const { token } = await tokenResponse.json() as { token: string }
  expect(token).toBeTruthy()
  return async function action<T>(name: string, data: object = {}): Promise<T> {
    const response = await user.page.request.post('/api/actions/' + name, {
      headers: { Authorization: 'Bearer ' + token }, data,
    })
    expect(response.ok(), name).toBe(true)
    const result = await response.json()
    expect(result.success, name).toBe(true)
    return result.data
  }
}

test('feedback stays with the submitted deck after a learner revises and reconnects', async ({ users }) => {
  const pair = await users(2)
  const sessions = await Promise.all(pair.map(async (user) => {
    const action = await signedInActions(user)
    return { page: user.page, action, dashboard: await action<Dashboard>('dashboard') }
  }))
  const fixture = sessions.flatMap((teacher, index) => {
    const learner = sessions[1 - index]
    return teacher.dashboard.classes.flatMap(classroom => {
      if (classroom.title !== 'Revision Room browser tests' || !teacher.dashboard.instructorClassIds.includes(classroom.id)) return []
      const team = learner.dashboard.teams.find(team => team.classId === classroom.id)
      return team ? [{ teacher, learner, classId: classroom.id, teamId: team.id }] : []
    })
  })[0]
  test.skip(!fixture, 'Enroll the second test account in a class named “Revision Room browser tests” owned by the other test account.')
  const { teacher, learner, classId, teamId } = fixture
  const assignment = await teacher.action<Assignment>('assignment-create', {
    classId, title: 'Snapshot review ' + crypto.randomUUID(), subject: 'Research',
    instructions: 'Explain the evidence.', rubric: '', template: 'research',
  })
  const room = new URLSearchParams({ assignment: assignment.id, team: teamId })
  const slidesUrl = '/home?view=slides&' + room
  await learner.page.goto(slidesUrl)
  const title = learner.page.getByLabel('Slide title', { exact: true })
  await title.fill('Evidence in version one')
  await learner.page.getByRole('button', { name: 'Submit for review' }).click()
  await learner.page.getByRole('button', { name: 'Submit version' }).click()
  await expect(learner.page.getByText('Version 1 was submitted for review.')).toBeVisible()
  await title.fill('Revised evidence')
  await expect(learner.page.getByText('Saved to the team draft', { exact: true })).toBeVisible()
  await learner.page.reload()
  await expect(title).toHaveValue('Revised evidence')

  await teacher.page.goto('/home?view=review&' + room)
  await expect(teacher.page.getByRole('heading', { name: 'Evidence in version one' })).toBeVisible()
  await teacher.page.getByLabel('Feedback for version').fill('Add a source to your evidence.')
  await teacher.page.getByRole('button', { name: 'Publish feedback' }).click()
  await expect(teacher.page.getByText('Feedback published.')).toBeVisible()

  await learner.page.goto('/home?view=takeaways&' + room)
  await learner.page.reload()
  await expect(learner.page.getByRole('heading', { name: 'Evidence in version one' })).toBeVisible()
  await expect(learner.page.getByText('Add a source to your evidence.')).toBeVisible()
})
