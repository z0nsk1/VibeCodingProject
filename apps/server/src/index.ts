import { createAppServer } from './app';

const port = Number(process.env.PORT ?? 3000);
const { http } = createAppServer();

http.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${port}`);
});
