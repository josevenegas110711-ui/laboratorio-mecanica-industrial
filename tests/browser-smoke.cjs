// UI test using a simulated Supabase SDK. Does not validate live RLS or authentication.
// Run: node tests/browser-smoke.cjs (install playwright and Chromium first; serve repo on 8765).
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[]; page.on('pageerror', e=>errors.push(e.message));
    const base='http://127.0.0.1:8765/';
    await page.route('**/cdn.jsdelivr.net/**',r=>r.fulfill({contentType:'application/javascript',body:'window.supabase={};'}));
    await page.goto(base);
    await page.getByText('La plataforma requiere configuración').waitFor();
    assert.equal(await page.locator('main').isVisible(),false);
    await page.route('**/auth-config.js',r=>r.fulfill({contentType:'application/javascript',body:"window.LAB_CONFIG={supabaseUrl:'https://mock.test',supabaseKey:'mock',allowSignup:true};"}));
    await page.unroute('**/cdn.jsdelivr.net/**');
    await page.route('**/cdn.jsdelivr.net/**',r=>r.fulfill({contentType:'application/javascript',body:`
      window.supabase={createClient(){
        let cb,current=null; const rows={one:[],two:[]};
        return {auth:{
          onAuthStateChange(fn){cb=fn;fn('INITIAL_SESSION',null)},
          async signInWithPassword({email}){current=email.startsWith('admin')?'admin':email.startsWith('two')?'two':'one';cb('SIGNED_IN',{user:{id:current}});return {data:{},error:null}},
          async signOut(){current=null;cb('SIGNED_OUT',null);return {error:null}},
          async signUp(){return {data:{session:null},error:null}},
          async resetPasswordForEmail(){return {error:null}}
        },from(table){
          let filters={};let q={select(){return q},eq(k,v){filters[k]=v;return q},order(){return q},
          async single(){return {data:{id:current,display_name:current==='admin'?'Docente':current==='one'?'Estudiante Uno':'Estudiante Dos',role:current==='admin'?'admin':'student'}}},
          async range(){return {data:table==='profiles'?[{id:'one',display_name:'Estudiante Uno'},{id:'two',display_name:'Estudiante Dos'}]:filters.user_id?rows[filters.user_id]||[]:[...rows.one,...rows.two]}},
          async upsert(r){const a=rows[r.user_id];let i=a.findIndex(v=>v.activity_key===r.activity_key);r.updated_at=new Date().toISOString();if(i>=0)a[i]=r;else a.push(r);return {error:null}}
          };return q
        }};
      }};
    `}));
    await page.goto(base+'#fresadora');
    await page.getByRole('button',{name:'Crear cuenta de estudiante'}).click();
    await page.locator('#fullName').fill('Estudiante Prueba');
    await page.locator('#email').fill('one@example.test');
    await page.locator('#password').fill('password123');
    await page.getByRole('button',{name:'Registrarme'}).click();
    await page.getByText('Si el correo puede registrarse').waitFor();
    async function login(email){
      await page.locator('#email').fill(email);
      await page.locator('#password').fill('password123');
      await page.getByRole('button',{name:'Iniciar sesión'}).click();
      await page.locator('#account').waitFor();
    }
    await login('one@example.test');
    await page.getByRole('heading',{name:'Fresadora vertical'}).waitFor();
    assert.equal(await page.locator('#adminNav').isVisible(),false);
    await page.evaluate(()=>location.hash='admin');
    await page.getByRole('heading',{name:'Torno paralelo'}).waitFor();
    await page.getByRole('button',{name:'Plan anual'}).click();
    await page.locator('#tasks').waitFor();
    assert.equal(await page.getByText('Docentes · Añadir guías y evaluaciones').count(),0);
    await page.locator('#tasks input').first().check();
    await page.getByText('1 de 9 actividades realizadas').waitFor();
    await page.locator('#syncStatus').waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Cerrar sesión'}).click();
    await page.getByRole('heading',{name:'Acceso a la plataforma'}).waitFor();
    await login('two@example.test');
    await page.getByRole('button',{name:'Plan anual'}).click();
    await page.getByText('0 de 9 actividades realizadas').waitFor();
    await page.getByRole('button',{name:'Cerrar sesión'}).click();
    await login('admin@example.test');
    await page.locator('#adminNav').click();
    await page.getByRole('heading',{name:'Administración'}).waitFor();
    await page.getByText('Estudiante Uno',{exact:true}).waitFor();
    assert.match(await page.locator('#adminBody tr').first().innerText(),/1 de 9|0 de 9/);
    assert.equal(await page.locator('#totalStudents').innerText(),'2');
    await page.locator('#studentSearch').fill('Uno');
    assert.equal(await page.locator('#adminBody tr').count(),1);
    assert.deepEqual(errors,[]);
    console.log('OK: configuration gate, signup, student routes, progress isolation, admin dashboard, search, sign out.');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
