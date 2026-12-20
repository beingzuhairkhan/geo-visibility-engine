import { Controller, Get, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('sources') @UseGuards(JwtAuthGuard)
export class DataSourcesController {
  constructor(private config: ConfigService) {}
  @Get() list() {
    const serpapi = Boolean(this.config.get('SERPAPI_API_KEY')); const serper = Boolean(this.config.get('SERPER_API_KEY'));
    return [
      ['google', 'SerpApi', serpapi, 'Google organic search results'], ['bing', 'SerpApi', serpapi, 'Bing organic search results'], ['youtube', 'SerpApi', serpapi, 'Video search metadata; no comments'], ['amazon', 'SerpApi', serpapi, 'Product listings; not discussion data'], ['google_trends', 'SerpApi', serpapi, 'Search interest over time; not discussion volume'], ['google_news', 'SerpApi', serpapi, 'Google News tab search results'], ['instagram_popular', 'SerpApi', serpapi, 'Popular public posts by keyword; not complete Instagram access'], ['instagram_profile', 'SerpApi', serpapi, 'Public profile posts for a supplied username; not private or complete Instagram access'], ['reddit', 'Serper.dev', serper, 'Google indexed Reddit pages only'], ['quora', 'Serper.dev', serper, 'Google indexed Quora pages only'], ['instagram_indexed', 'Serper.dev', serper, 'Google indexed Instagram pages only'],
    ].map(([source, provider, configured, capability]) => ({ source, provider, configured, status: configured ? 'configured' : 'not_configured', capability }));
  }
  @Get('health') health() { return { checkedAt: new Date().toISOString(), meaning: 'Credential configuration presence only; not a provider API smoke test', providers: { serper: this.config.get('SERPER_API_KEY') ? 'configured' : 'not_configured', serpapi: this.config.get('SERPAPI_API_KEY') ? 'configured' : 'not_configured' } }; }
}
