import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ApiError, type CaptureResult, type UploadedPhoto } from '../api/client';
import { fakeClient } from '../test/fixtures';

const png = (name: string) => new File(['png'], name, { type: 'image/png' });

function uploaded(categoryId: string, description: string | null, id = 'photo_9'): UploadedPhoto {
  return { id, category_id: categoryId, url: `https://cdn.example.com/${id}.jpg`, uploaded_at: '2026-11-30T20:00:00Z', description };
}

function captured(...items: UploadedPhoto[]): CaptureResult {
  return { capture: { id: 'capture_1', url: 'https://cdn.example.com/capture.jpg', uploaded_at: '2026-11-30T20:00:00Z' }, items, skipped: 0 };
}

function sections() {
  return screen.getByRole('navigation', { name: 'Sections' });
}

function queue() {
  return screen.getByRole('list', { name: 'Uploads' });
}

describe('Add photos', () => {
  it('cuts every item out of each photo and sorts them when AI is on', async () => {
    const user = userEvent.setup();
    const results = [
      {
        ...captured(
          uploaded('tops', 'Navy hoodie', 'photo_a'),
          uploaded('bottoms', 'Dark jeans', 'photo_b'),
          uploaded('shoes', 'White sneakers', 'photo_c'),
        ),
        skipped: 1,
      },
      captured(uploaded('tops', 'Rust tee', 'photo_d')),
    ];
    const client = fakeClient({ addCapture: vi.fn(async () => results.shift()!) });
    render(<App client={client} />);

    await user.click(within(sections()).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByLabelText('Category')).toHaveValue('auto'));
    await user.upload(screen.getByLabelText('Choose photos'), [png('glasses-1.jpg'), png('glasses-2.jpg')]);

    expect(await within(queue()).findByText('Found 3 items (1 skipped)')).toBeInTheDocument();
    expect(await within(queue()).findByText('Tops · Rust tee')).toBeInTheDocument();
    const found = within(queue()).getByRole('list', { name: 'Items found in glasses-1.jpg' });
    expect(within(found).getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
      'Navy hoodie',
      'Dark jeans',
      'White sneakers',
    ]);
    expect(client.addCapture).toHaveBeenCalledTimes(2);
    expect(client.uploadPhoto).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('2 added');
  });

  it('uses the closet’s category when AI is off', async () => {
    const user = userEvent.setup();
    const client = fakeClient({
      getConfig: vi.fn(async () => ({ ai_enabled: false, max_upload_bytes: 1 })),
      uploadPhoto: vi.fn(async () => uploaded('tops', null)),
    });
    window.history.replaceState(null, '', '/?category=tops');
    render(<App client={client} />);

    await user.click(await screen.findByRole('button', { name: 'Add photos' }));

    const select = screen.getByLabelText('Category');
    expect(select).toHaveValue('tops');
    expect(within(select).queryByRole('option', { name: 'Detect automatically' })).not.toBeInTheDocument();
    await user.upload(screen.getByLabelText('Take photo'), png('IMG_1.jpg'));
    expect(await within(queue()).findByText('Added to Tops')).toBeInTheDocument();
    expect(client.uploadPhoto).toHaveBeenCalledWith('tops', expect.any(File));
  });

  it('holds photos until a category is chosen when AI is off', async () => {
    const user = userEvent.setup();
    const client = fakeClient({
      getConfig: vi.fn(async () => ({ ai_enabled: false, max_upload_bytes: 1 })),
      uploadPhoto: vi.fn(async () => uploaded('shoes', null)),
    });
    window.history.replaceState(null, '', '/?view=add');
    render(<App client={client} />);

    await user.upload(await screen.findByLabelText('Choose photos'), png('boots.jpg'));
    expect(within(queue()).getByText('Choose a category above')).toBeInTheDocument();
    expect(client.uploadPhoto).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText('Category'), 'shoes');

    expect(await within(queue()).findByText('Added to Shoes')).toBeInTheDocument();
    expect(client.uploadPhoto).toHaveBeenCalledWith('shoes', expect.any(File));
  });

  it('skips photos that are not clothing', async () => {
    const user = userEvent.setup();
    const client = fakeClient({
      addCapture: vi.fn().mockRejectedValue(new ApiError(422, 'no_items_found', 'Couldn’t find any clothing')),
    });
    window.history.replaceState(null, '', '/?view=add');
    render(<App client={client} />);

    await user.upload(await screen.findByLabelText('Choose photos'), png('dog.jpg'));

    expect(await within(queue()).findByText('Skipped: no clothing found')).toBeInTheDocument();
    expect(within(queue()).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('retries a failed upload with the category chosen now', async () => {
    const user = userEvent.setup();
    const addCapture = vi.fn().mockRejectedValueOnce(new ApiError(502, 'ai_failed', 'Claude API error 529: overloaded'));
    const uploadPhoto = vi.fn().mockResolvedValueOnce(uploaded('shoes', 'Parka'));
    window.history.replaceState(null, '', '/?view=add');
    render(<App client={fakeClient({ addCapture, uploadPhoto })} />);

    await user.upload(await screen.findByLabelText('Choose photos'), png('parka.jpg'));
    expect(await within(queue()).findByText(/overloaded/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Category'), 'shoes');
    await user.click(within(queue()).getByRole('button', { name: 'Retry' }));

    expect(await within(queue()).findByText('Shoes · Parka')).toBeInTheDocument();
    expect(addCapture).toHaveBeenCalledTimes(1);
    expect(uploadPhoto).toHaveBeenCalledWith('shoes', expect.any(File));
  });

  it('uploads at most two photos at a time', async () => {
    const user = userEvent.setup();
    const pending: ((result: CaptureResult) => void)[] = [];
    const addCapture = vi.fn(() => new Promise<CaptureResult>((resolve) => pending.push(resolve)));
    window.history.replaceState(null, '', '/?view=add');
    render(<App client={fakeClient({ addCapture })} />);

    await user.upload(await screen.findByLabelText('Choose photos'), [png('1.jpg'), png('2.jpg'), png('3.jpg')]);

    await waitFor(() => expect(addCapture).toHaveBeenCalledTimes(2));
    expect(within(queue()).getAllByText('Waiting…')).toHaveLength(1);
    pending.shift()!(captured(uploaded('tops', 'Tee', 'photo_1')));
    await waitFor(() => expect(addCapture).toHaveBeenCalledTimes(3));
  });

  it('refreshes the closet after uploads', async () => {
    const user = userEvent.setup();
    const client = fakeClient({ addCapture: vi.fn(async () => captured(uploaded('shoes', 'Boots'))) });
    render(<App client={client} />);
    await screen.findByRole('heading', { name: 'Shoes' });
    const loadsBefore = vi.mocked(client.getCategoryPhotos).mock.calls.length;

    await user.click(within(sections()).getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByLabelText('Choose photos'), png('boots.jpg'));
    await within(queue()).findByText('Shoes · Boots');
    await user.click(screen.getByRole('button', { name: 'View closet' }));

    await waitFor(() => expect(vi.mocked(client.getCategoryPhotos).mock.calls.length).toBe(loadsBefore + 1));
    expect(screen.getByText('2 items')).toBeInTheDocument(); // Shoes went from 1 to 2
  });

  it('picks up photos shared to the app', async () => {
    const shared = new Map<string, Response>([
      ['/shared/1-0', new Response('jpg-bytes', { headers: { 'Content-Type': 'image/jpeg', 'X-File-Name': 'glasses%201.jpg' } })],
    ]);
    const cache = {
      keys: async () => [...shared.keys()].map((path) => new Request(`http://localhost${path}`)),
      match: async (request: Request) => shared.get(new URL(request.url).pathname),
      delete: async (request: Request) => shared.delete(new URL(request.url).pathname),
    };
    vi.stubGlobal('caches', { open: async () => cache });
    const client = fakeClient({ addCapture: vi.fn(async () => captured(uploaded('tops', 'Sage tee'))) });
    window.history.replaceState(null, '', '/?view=add&shared=1');
    render(<App client={client} />);

    expect(await screen.findByText('glasses 1.jpg')).toBeInTheDocument();
    expect(await screen.findByText('Tops · Sage tee')).toBeInTheDocument();
    const [file] = vi.mocked(client.addCapture).mock.calls[0]!;
    expect(file).toMatchObject({ name: 'glasses 1.jpg', type: 'image/jpeg' });
    expect(shared.size).toBe(0);
    expect(window.location.search).toBe('?view=add');
  });
});
