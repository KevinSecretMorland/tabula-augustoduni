#ifndef TABULA_PREDICTION_CPU_H
#define TABULA_PREDICTION_CPU_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
// All arrays are copied into an owned session; doubles preserve source precision.
void *tabula_cpu_create(const void *a,const void *b,uint32_t ac,uint32_t bc,uint32_t layers,const double *scales,const uint32_t *methods,const double *inverse,uint32_t globalMethod);
int tabula_cpu_model(void *session,const void *points,const void *values,uint32_t n,uint32_t k,const double *mean,const double *std,const double *weights,int bank);
int tabula_cpu_batch(void *session,uint64_t start,uint32_t count,double *groups,float *scores);
int tabula_cpu_options(void *session,const double *weights,int anchored);
int tabula_cpu_features(void *session,uint64_t start,uint32_t count,float *output);
int tabula_cpu_search(void *session,uint32_t sourceStart,uint32_t sourceCount,uint32_t targetStart,uint32_t targetCount,uint32_t k,double *output);
void tabula_cpu_destroy(void *session);
#ifdef __cplusplus
}
#endif
#endif

#include "GTReader.h"

#ifdef __cplusplus
extern "C"
#endif
int tabula_cpu_elementary(const void *a,const void *b,uint32_t rows,uint32_t layers,const double *scales,const double *inverse,const double *weights,int anchored,double *output,int (*cancelled)(void *),void *context);

#include "Compute.h"
