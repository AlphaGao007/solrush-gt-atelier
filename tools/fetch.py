import subprocess,json,concurrent.futures,os,sys,pathlib
root=pathlib.Path(__file__).resolve().parent.parent
os.chdir(root)
def load(url,path):
 if not os.path.isfile(path) or os.path.getsize(path)<1024:
  subprocess.run(['curl','--max-time','95','--fail','--retry','2','-sSL',url,'-o',path],check=True)
 return os.path.getsize(path)
def material(params):
 name,key,res=params.split(':')
 path=f'qa/{name}.json'
 load('https://api.polyhaven.com/files/'+name,path)
 data=json.load(open(path))
 for channel,suffix in [('Diffuse',''),('nor_gl','N'),('Rough','R')] if key=='road' else [('Diffuse',''),('nor_gl','N')]:
  url=data[channel][res]['jpg']['url']
  output=f'assets/{key}{suffix}.jpg'
  print(output,url,load(url,output),flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as p:
 list(p.map(material,sys.argv[1:]))
