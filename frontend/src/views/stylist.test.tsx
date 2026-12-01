import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ApiError } from '../api/client';
import { fakeClient } from '../test/fixtures';

const CHICAGO = { label: 'Chicago, Illinois', latitude: 41.85, longitude: -87.65, country: 'United States' };

function sections() {
  return screen.getByRole('navigation', { name: 'Sections' });
}

function saveLocation(location = CHICAGO) {
  window.localStorage.setItem('wardrobe.location', JSON.stringify(location));
}

describe('Outfits', () => {
  it('asks for a location, then shows the weather there', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    const client = fakeClient();
    render(<App client={client} />);

    await user.click(within(sections()).getByRole('button', { name: 'Outfits' }));
    expect(screen.getByRole('heading', { name: 'Where are you today?' })).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'City' }), 'Chic');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.click(await screen.findByRole('button', { name: 'Chicago, Illinois, United States' }));

    expect(client.searchPlaces).toHaveBeenCalledWith('Chic');
    const weather = await screen.findByRole('region', { name: 'Weather' });
    expect(within(weather).getByText('Overcast')).toBeInTheDocument();
    expect(screen.getByText(/Chicago, Illinois/)).toBeInTheDocument();
    expect(client.getWeather).toHaveBeenCalledWith({ latitude: 41.85, longitude: -87.65 }, expect.any(AbortSignal));
    expect(JSON.parse(window.localStorage.getItem('wardrobe.location')!)).toMatchObject({ label: 'Chicago, Illinois' });
    expect(window.location.search).toBe('?view=outfits');
  });

  it('uses the browser location when allowed', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({ coords: { latitude: 40.1164, longitude: -88.2434 } } as GeolocationPosition),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const client = fakeClient();
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={client} />);

    await user.click(await screen.findByRole('button', { name: 'Use my location' }));

    expect(await screen.findByRole('region', { name: 'Weather' })).toBeInTheDocument();
    expect(client.getWeather).toHaveBeenCalledWith({ latitude: 40.116, longitude: -88.243 }, expect.any(AbortSignal));
  });

  it('switches the temperature unit', async () => {
    saveLocation();
    window.localStorage.setItem('wardrobe.temperatureUnit', 'f');
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={fakeClient()} />);

    const weather = await screen.findByRole('region', { name: 'Weather' });
    expect(within(weather).getByText('38°')).toBeInTheDocument();
    await user.click(within(weather).getByRole('button', { name: '°C' }));

    expect(within(weather).getByText('3°')).toBeInTheDocument();
    expect(window.localStorage.getItem('wardrobe.temperatureUnit')).toBe('c');
  });

  it('suggests outfits for the occasion and shows trends', async () => {
    saveLocation();
    const user = userEvent.setup();
    const client = fakeClient();
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={client} />);

    await screen.findByRole('region', { name: 'Weather' });
    await user.selectOptions(screen.getByLabelText('Occasion'), 'work');
    await user.type(screen.getByLabelText(/Anything else/), 'Walking a lot');
    await user.click(screen.getByRole('button', { name: 'Suggest outfits' }));

    expect(client.suggestOutfits).toHaveBeenCalledWith(
      { latitude: 41.85, longitude: -87.65, occasion: 'work', notes: 'Walking a lot' },
      expect.any(AbortSignal),
    );
    await screen.findByRole('list', { name: 'Suggested outfits' });
    const card = screen.getByRole('heading', { name: 'Rainy-day earth tones' }).closest('li')!;
    expect(within(card).getByRole('img', { name: 'Base layer: Rust tee' })).toHaveAttribute('src', 'https://cdn.example.com/tee.jpg');
    expect(within(card).getByRole('img', { name: 'Bottom: Dark jeans' })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Shoes: Brown boots' })).toBeInTheDocument();
    const layers = within(card).getByRole('list', { name: 'Layers, outer to inner' });
    expect(within(layers).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Outer Waxed jacket',
      'Mid Oatmeal hoodie',
      'Base Rust tee',
    ]);
    expect(within(card).getByText('Warm enough')).toBeInTheDocument();
    expect(within(card).getByRole('list', { name: 'Things to check' })).toHaveTextContent('isn’t water-resistant');
    expect(within(card).getByText('Leans into chocolate brown.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Layering plan' })).toHaveTextContent(
      '3 layers today · feels like 31° to 39° · rain or snow likely, so wear a water-resistant outer layer · add a beanie, scarf and gloves',
    );
    expect(screen.getByText('A waterproof jacket')).toBeInTheDocument();

    // Trend sources: real links only, never javascript: URLs.
    expect(screen.getByRole('link', { name: 'vogue.example.com' })).toHaveAttribute('href', 'https://www.vogue.example.com/trends');
    expect(screen.queryByRole('link', { name: /alert/ })).not.toBeInTheDocument();
  });

  it('builds outfits around a trend, using closet items that already fit it', async () => {
    saveLocation();
    const user = userEvent.setup();
    const client = fakeClient();
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={client} />);

    await screen.findByRole('region', { name: 'Weather' });
    await user.click(screen.getByRole('button', { name: 'Suggest outfits' }));
    await screen.findByRole('list', { name: 'Suggested outfits' });
    const trend = screen.getByRole('heading', { name: 'Chocolate brown' }).closest('li')!;
    expect(within(trend).getByRole('img', { name: 'Brown boots' })).toBeInTheDocument();
    await user.click(within(trend).getByRole('button', { name: 'Build an outfit around this' }));

    expect(client.suggestOutfits).toHaveBeenLastCalledWith(
      expect.objectContaining({ trend: 'Chocolate brown' }),
      expect.any(AbortSignal),
    );
    expect(screen.getByText('Trend: Chocolate brown')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stop focusing on Chocolate brown' }));
    expect(screen.queryByText('Trend: Chocolate brown')).not.toBeInTheDocument();
  });

  it('hands missing pieces over to the shop', async () => {
    saveLocation();
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={fakeClient()} />);

    await screen.findByRole('region', { name: 'Weather' });
    await user.click(screen.getByRole('button', { name: 'Suggest outfits' }));
    await user.click(await screen.findByRole('button', { name: 'Find pieces to buy' }));

    expect(screen.getByRole('heading', { name: 'Shop' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Looking for anything/)).toHaveValue('A waterproof jacket');
  });

  it('explains when suggestions are not configured on the server', async () => {
    saveLocation();
    const user = userEvent.setup();
    const client = fakeClient({
      suggestOutfits: vi.fn().mockRejectedValue(new ApiError(503, 'ai_not_configured', 'Set ANTHROPIC_API_KEY')),
    });
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={client} />);

    await screen.findByRole('region', { name: 'Weather' });
    await user.click(screen.getByRole('button', { name: 'Suggest outfits' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Suggestions aren’t switched on yet.');
  });

  it('sends people to the closet when there is too little to work with', async () => {
    saveLocation();
    const user = userEvent.setup();
    const client = fakeClient({
      suggestOutfits: vi
        .fn()
        .mockRejectedValue(new ApiError(422, 'not_enough_items', 'Your closet is empty. Add some photos first.')),
    });
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={client} />);

    await screen.findByRole('region', { name: 'Weather' });
    await user.click(screen.getByRole('button', { name: 'Suggest outfits' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your closet is empty.');
    await user.click(screen.getByRole('button', { name: 'Go to your closet' }));

    expect(within(sections()).getByRole('button', { name: 'Closet' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps results when switching tabs and back', async () => {
    saveLocation();
    const user = userEvent.setup();
    const client = fakeClient();
    window.history.replaceState(null, '', '/?view=outfits');
    render(<App client={client} />);

    await screen.findByRole('region', { name: 'Weather' });
    await user.click(screen.getByRole('button', { name: 'Suggest outfits' }));
    await screen.findByRole('list', { name: 'Suggested outfits' });
    await user.click(within(sections()).getByRole('button', { name: 'Closet' }));
    await user.click(within(sections()).getByRole('button', { name: 'Outfits' }));

    expect(screen.getByRole('list', { name: 'Suggested outfits' })).toBeInTheDocument();
    expect(client.suggestOutfits).toHaveBeenCalledTimes(1);
  });
});

describe('Shop', () => {
  it('finds pieces with only safe links, plus a store search', async () => {
    saveLocation();
    const user = userEvent.setup();
    const client = fakeClient();
    window.history.replaceState(null, '', '/?view=shop');
    render(<App client={client} />);

    await user.selectOptions(await screen.findByLabelText('Budget per piece'), '50_150');
    await user.click(screen.getByRole('button', { name: 'Find pieces' }));

    expect(client.suggestShopping).toHaveBeenCalledWith(
      { latitude: 41.85, longitude: -87.65, budget: '50_150', country: 'United States', notes: undefined },
      expect.any(AbortSignal),
    );
    await screen.findByRole('list', { name: 'Pieces to consider' });
    const card = screen.getByRole('heading', { name: 'Waterproof trench coat' }).closest('li')!;
    expect(within(card).getByRole('heading', { name: 'Waterproof trench coat' })).toBeInTheDocument();
    expect(within(card).getByText('Tops')).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Rust tee' })).toBeInTheDocument();

    const links = within(card).getByRole('list', { name: 'Where to buy Waterproof trench coat' });
    expect(within(links).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      'https://shop.example.com/trench',
    ]);
    expect(within(card).getByRole('link', { name: 'Compare more stores' })).toHaveAttribute(
      'href',
      'https://www.google.com/search?tbm=shop&q=Waterproof%20trench%20coat',
    );
  });

  it('works without a saved location', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    const client = fakeClient();
    window.history.replaceState(null, '', '/?view=shop');
    render(<App client={client} />);

    await user.click(await screen.findByRole('button', { name: 'Find pieces' }));

    const [request] = vi.mocked(client.suggestShopping).mock.calls[0]!;
    expect(request).not.toHaveProperty('latitude');
    expect(request.budget).toBe('any');
  });
});
